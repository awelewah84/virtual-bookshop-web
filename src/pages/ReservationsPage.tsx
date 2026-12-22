import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { DeleteOrderDialog } from '../components/DeleteOrderDialog'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import {
  cancelReservation,
  reopenReservation,
  completeReservation,
  listCatalog,
  listReservations,
  recordChangeOwed,
  recordReservationPayment,
  updateReservationAdmin,
} from '../lib/api'
import { formatCurrency } from '../lib/currency'
import { fromPence, parseMoneyToPence, toPence } from '../lib/money'
import type { Book, OrderLineInput, Reservation } from '../types/api'

const RESERVATION_REFRESH_MS = 30_000
const PAGE_SIZE = 40
const MAX_BOOKS_PER_ORDER = 30
const MAX_COPIES_PER_TITLE = 50
/** Matches the server: admins can record change owed up to 48 hours after a sale. */
const CHANGE_OWED_WINDOW_MS = 48 * 60 * 60 * 1000

function canRecordChangeOwed(order: Reservation): boolean {
  if (order.status !== 'PAID' || !order.completedAt) {
    return false
  }
  const completedAt = new Date(order.completedAt).getTime()
  return Number.isFinite(completedAt) && Date.now() - completedAt <= CHANGE_OWED_WINDOW_MS
}

function itemQuantity(item: { quantity?: number }): number {
  return typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1
}

type OrderFilter = 'open' | 'balance' | 'owed' | 'paid' | 'closed' | 'all'

const FILTERS: Array<{ value: OrderFilter; label: string }> = [
  { value: 'open', label: 'Open' },
  { value: 'balance', label: 'Deposit paid' },
  { value: 'owed', label: 'Owed to member' },
  { value: 'paid', label: 'Paid' },
  { value: 'closed', label: 'Cancelled / expired' },
  { value: 'all', label: 'All' },
]

function balancePence(order: Reservation): number {
  return toPence(order.balanceDue)
}

function paidPence(order: Reservation): number {
  return toPence(order.amountPaid)
}

function matchesFilter(order: Reservation, filter: OrderFilter): boolean {
  const status = String(order.status ?? '')

  switch (filter) {
    case 'open':
      return status === 'ACTIVE'
    case 'balance':
      return status === 'ACTIVE' && paidPence(order) > 0 && balancePence(order) > 0
    case 'owed':
      return balancePence(order) < 0
    case 'paid':
      return status === 'PAID'
    case 'closed':
      return status === 'CANCELLED' || status === 'EXPIRED'
    default:
      return true
  }
}

function statusClassName(status: string): string {
  const normalized = status.toLowerCase()
  if (normalized === 'active') {
    return 'status-badge status-active'
  }
  if (normalized === 'paid') {
    return 'status-badge status-completed'
  }
  if (normalized === 'cancelled' || normalized === 'expired') {
    return `status-badge status-${normalized}`
  }
  return 'status-badge'
}

function statusLabel(status: string): string {
  if (status === 'ACTIVE') {
    return 'Open'
  }
  return status.charAt(0) + status.slice(1).toLowerCase()
}

function formatDateTime(value: unknown): string {
  if (!value) {
    return '-'
  }
  const date = new Date(String(value))
  return Number.isNaN(date.getTime())
    ? '-'
    : date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function getExpiryText(order: Reservation): string {
  if (order.status !== 'ACTIVE' || paidPence(order) > 0 || !order.expiresAt) {
    return ''
  }

  const diffMs = new Date(String(order.expiresAt)).getTime() - Date.now()
  if (Number.isNaN(diffMs)) {
    return ''
  }
  if (diffMs <= 0) {
    return 'Hold has run out'
  }

  const totalMinutes = Math.floor(diffMs / 60_000)
  const hours = Math.floor(totalMinutes / 60)
  return hours > 0 ? `Held for ${hours}h ${totalMinutes % 60}m more` : `Held for ${totalMinutes}m more`
}

/** The one line a steward needs: has this member paid, and who owes whom. */
function MoneyStatus({ order }: { order: Reservation }) {
  const balance = balancePence(order)
  const paid = paidPence(order)
  const status = String(order.status ?? '')

  if (balance < 0) {
    return (
      <p className="money-callout owed-to-member">
        Bookshop owes member <strong>{formatCurrency(fromPence(-balance))}</strong>
        <small>
          {status === 'CANCELLED' || status === 'EXPIRED'
            ? `Paid ${formatCurrency(fromPence(paid))}, order ${status.toLowerCase()}`
            : `Paid ${formatCurrency(fromPence(paid))} against ${formatCurrency(order.totalCost ?? 0)}`}
        </small>
      </p>
    )
  }

  if (status === 'ACTIVE' && paid > 0 && balance > 0) {
    return (
      <p className="money-callout balance-due">
        <strong>{formatCurrency(fromPence(balance))}</strong> to complete
        <small>Deposit paid: {formatCurrency(fromPence(paid))}</small>
      </p>
    )
  }

  if (status === 'ACTIVE' && balance > 0) {
    return (
      <p className="money-callout unpaid">
        <strong>{formatCurrency(fromPence(balance))}</strong> to pay
        <small>Nothing paid yet</small>
      </p>
    )
  }

  if (status === 'ACTIVE') {
    return (
      <p className="money-callout settled">
        Fully paid <small>Ready to hand over</small>
      </p>
    )
  }

  if (status === 'PAID') {
    return (
      <p className="money-callout settled">
        Paid in full <small>{formatCurrency(fromPence(paid))}</small>
      </p>
    )
  }

  return null
}

type PaymentDialogState = { order: Reservation; kind: 'payment' | 'refund' }

function PaymentDialog({ state, onClose }: { state: PaymentDialogState; onClose: () => void }) {
  const { order, kind } = state
  const toast = useToast()
  const queryClient = useQueryClient()
  const reservationNo = String(order.reservationNo ?? '')
  const maxPence = Math.abs(balancePence(order))
  const [amountText, setAmountText] = useState(fromPence(maxPence).toFixed(2))
  const [error, setError] = useState('')
  const amountPence = parseMoneyToPence(amountText)
  const isRefund = kind === 'refund'

  const mutation = useMutation({
    mutationFn: (pence: number) =>
      recordReservationPayment(reservationNo, {
        amount: fromPence(isRefund ? -pence : pence),
        note: isRefund ? 'Refund' : pence < maxPence ? 'Deposit' : paidPence(order) > 0 ? 'Balance paid' : undefined,
      }),
    onSuccess: async (updated) => {
      const remaining = toPence(updated.balanceDue)
      toast.success(
        isRefund
          ? 'Refund recorded.'
          : remaining > 0
            ? `Payment recorded. ${formatCurrency(fromPence(remaining))} still to pay.`
            : 'Paid in full. Order completed.',
      )
      await queryClient.invalidateQueries({ queryKey: ['reservations'] })
      onClose()
    },
    onError: (mutationError) => setError(mutationError.message),
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')

    if (amountPence === null || amountPence <= 0) {
      setError('Enter an amount, for example 5 or 5.50.')
      return
    }

    if (amountPence > maxPence) {
      setError(
        isRefund
          ? `The member is only owed ${formatCurrency(fromPence(maxPence))}.`
          : `Only ${formatCurrency(fromPence(maxPence))} is left to pay. Give change for anything over.`,
      )
      return
    }

    mutation.mutate(amountPence)
  }

  const remainingAfter = amountPence !== null && amountPence > 0 && amountPence < maxPence ? maxPence - amountPence : 0

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="panel modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={isRefund ? 'Record refund' : 'Take payment'}
        onClick={(event) => event.stopPropagation()}
      >
        <h2>{isRefund ? 'Refund member' : 'Take payment'}</h2>
        <p className="panel-note">
          {String(order.customerName ?? '')} · {reservationNo}
        </p>

        <dl className="money-summary">
          <div>
            <dt>Order total</dt>
            <dd>{formatCurrency(order.totalCost ?? 0)}</dd>
          </div>
          <div>
            <dt>Paid so far</dt>
            <dd>{formatCurrency(order.amountPaid ?? 0)}</dd>
          </div>
          <div>
            <dt>{isRefund ? 'Owed to member' : 'Left to pay'}</dt>
            <dd>{formatCurrency(fromPence(maxPence))}</dd>
          </div>
        </dl>

        <form onSubmit={submit}>
          <label className="field">
            <span>{isRefund ? 'Amount given back (£)' : 'Amount received now (£)'}</span>
            <input
              type="text"
              inputMode="decimal"
              value={amountText}
              onChange={(event) => setAmountText(event.target.value)}
              autoFocus
              autoComplete="off"
            />
          </label>

          {!isRefund && remainingAfter > 0 && (
            <p className="money-callout balance-due">
              Part payment. <strong>{formatCurrency(fromPence(remainingAfter))}</strong> will still be owed.
            </p>
          )}
          {error && <div className="error-banner">{error}</div>}

          <div className="reservation-actions">
            <button type="submit" className="btn-large" disabled={mutation.isPending}>
              {mutation.isPending
                ? 'Saving...'
                : isRefund
                  ? 'Record refund'
                  : remainingAfter > 0
                    ? 'Record part payment'
                    : 'Paid - complete order'}
            </button>
            <button type="button" className="ghost" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

/** Admin: the member handed over more cash than the total and the desk could not give change. */
function ChangeOwedDialog({ order, onClose }: { order: Reservation; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const reservationNo = String(order.reservationNo ?? '')
  const takenPence = (order.payments ?? []).reduce((sum, payment) => sum + Math.max(toPence(payment.amount), 0), 0)
  const [cashText, setCashText] = useState('')
  const [noteText, setNoteText] = useState('')
  const [error, setError] = useState('')
  const cashPence = parseMoneyToPence(cashText)
  const owedPence = cashPence !== null ? cashPence - takenPence : 0

  const mutation = useMutation({
    mutationFn: (pence: number) =>
      recordChangeOwed(reservationNo, { cashReceived: fromPence(pence), note: noteText.trim() || undefined }),
    onSuccess: async (updated) => {
      const owed = Math.max(-toPence(updated.balanceDue), 0)
      toast.success(`Recorded. ${formatCurrency(fromPence(owed))} now owed to the member.`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['reservations'] }),
        queryClient.invalidateQueries({ queryKey: ['sales-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['cash-summary'] }),
      ])
      onClose()
    },
    onError: (mutationError) => setError(mutationError.message),
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')

    if (cashPence === null || cashPence <= 0) {
      setError('Enter the cash the member handed over, for example 10 or 20.')
      return
    }
    if (owedPence <= 0) {
      setError(`${formatCurrency(fromPence(takenPence))} is already recorded. Enter the full cash handed over.`)
      return
    }

    mutation.mutate(cashPence)
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="panel modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Record change owed"
        onClick={(event) => event.stopPropagation()}
      >
        <h2>Record change owed</h2>
        <p className="panel-note">
          {String(order.customerName ?? '')} · {reservationNo}
        </p>
        <p className="panel-note">
          Use this when the member paid more than the total and was not given their change. Pay it back later with
          Refund.
        </p>

        <dl className="money-summary">
          <div>
            <dt>Order total</dt>
            <dd>{formatCurrency(order.totalCost ?? 0)}</dd>
          </div>
          <div>
            <dt>Cash recorded</dt>
            <dd>{formatCurrency(fromPence(takenPence))}</dd>
          </div>
          <div>
            <dt>Change owed</dt>
            <dd>{formatCurrency(fromPence(Math.max(owedPence, 0)))}</dd>
          </div>
        </dl>

        <form onSubmit={submit}>
          <label className="field">
            <span>Cash the member handed over (£)</span>
            <input
              type="text"
              inputMode="decimal"
              value={cashText}
              onChange={(event) => setCashText(event.target.value)}
              placeholder="10.00"
              autoFocus
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>Note (optional)</span>
            <input
              type="text"
              value={noteText}
              onChange={(event) => setNoteText(event.target.value)}
              placeholder="No change in the till"
              maxLength={120}
              autoComplete="off"
            />
          </label>

          {owedPence > 0 && (
            <p className="money-callout owed-to-member">
              Change owed to member: <strong>{formatCurrency(fromPence(owedPence))}</strong>
            </p>
          )}
          {error && <div className="error-banner">{error}</div>}

          <div className="reservation-actions">
            <button type="submit" className="btn-large" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving...' : 'Record change owed'}
            </button>
            <button type="button" className="ghost" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function EditOrderDialog({ order, catalog, onClose }: { order: Reservation; catalog: Book[]; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const reservationNo = String(order.reservationNo ?? '')
  const [customerName, setCustomerName] = useState(String(order.customerName ?? ''))
  const [customerEmail, setCustomerEmail] = useState(String(order.customerEmail ?? ''))
  const [lines, setLines] = useState<OrderLineInput[]>(() =>
    (order.items ?? []).filter((item) => item.bookId).map((item) => ({ bookId: item.bookId, quantity: itemQuantity(item) })),
  )
  const bookIds = useMemo(() => lines.map((line) => line.bookId), [lines])
  const originalQuantityById = useMemo(
    () => new Map((order.items ?? []).map((item) => [item.bookId, itemQuantity(item)])),
    [order.items],
  )
  const stockById = useMemo(
    () =>
      new Map(
        catalog.map((book) => [String(book.bookId ?? book.id ?? ''), typeof book.stock === 'number' ? book.stock : 0]),
      ),
    [catalog],
  )

  // Copies already on this order are held for it, on top of what is left on the shelf.
  const maxQuantityFor = (bookId: string) =>
    Math.min(MAX_COPIES_PER_TITLE, (originalQuantityById.get(bookId) ?? 0) + (stockById.get(bookId) ?? 0))

  const changeQuantity = (bookId: string, delta: number) => {
    setLines((previous) =>
      previous.map((line) =>
        line.bookId === bookId
          ? { ...line, quantity: Math.max(1, Math.min(maxQuantityFor(bookId), line.quantity + delta)) }
          : line,
      ),
    )
  }
  const [error, setError] = useState('')

  const originalTitleById = useMemo(
    () => new Map((order.items ?? []).map((item) => [item.bookId, String(item.title ?? item.bookId)])),
    [order.items],
  )

  const addableBooks = useMemo(
    () =>
      catalog
        .map((book) => ({
          id: String(book.bookId ?? book.id ?? ''),
          title: String(book.title ?? 'Untitled'),
          stock: typeof book.stock === 'number' ? book.stock : 0,
          price: book.price,
        }))
        .filter((book) => book.id && !bookIds.includes(book.id) && book.stock > 0)
        .sort((left, right) => left.title.localeCompare(right.title)),
    [bookIds, catalog],
  )

  const titleFor = (bookId: string) =>
    originalTitleById.get(bookId) ??
    String(catalog.find((book) => String(book.bookId ?? book.id ?? '') === bookId)?.title ?? bookId)

  const mutation = useMutation({
    mutationFn: () =>
      updateReservationAdmin(reservationNo, {
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim() || undefined,
        items: lines,
      }),
    onSuccess: async () => {
      toast.success('Order updated.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['reservations'] }),
        queryClient.invalidateQueries({ queryKey: ['catalog'] }),
      ])
      onClose()
    },
    onError: (mutationError) => setError(mutationError.message),
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')

    if (customerName.trim().length < 2) {
      setError("Enter the member's name.")
      return
    }
    if (bookIds.length === 0) {
      setError('An order needs at least one book. Cancel the order instead.')
      return
    }

    mutation.mutate()
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="panel modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Edit order"
        onClick={(event) => event.stopPropagation()}
      >
        <h2>Edit order</h2>
        <p className="panel-note">{reservationNo}</p>

        <form onSubmit={submit}>
          <label className="field">
            <span>Member's name</span>
            <input type="text" value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
          </label>

          <label className="field">
            <span>Email (optional)</span>
            <input type="email" value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} />
          </label>

          <div className="field">
            <span>Books</span>
            <ul className="basket-list">
              {lines.map(({ bookId, quantity }) => (
                <li key={bookId}>
                  <span>
                    <strong>{titleFor(bookId)}</strong>
                  </span>
                  <span className="qty-stepper">
                    <button
                      type="button"
                      className="ghost icon-btn"
                      onClick={() =>
                        quantity <= 1
                          ? setLines((previous) => previous.filter((line) => line.bookId !== bookId))
                          : changeQuantity(bookId, -1)
                      }
                      aria-label={quantity <= 1 ? `Remove ${titleFor(bookId)}` : `One fewer ${titleFor(bookId)}`}
                    >
                      {quantity <= 1 ? '×' : '−'}
                    </button>
                    <output aria-label="Copies">{quantity}</output>
                    <button
                      type="button"
                      className="ghost icon-btn"
                      onClick={() => changeQuantity(bookId, 1)}
                      disabled={quantity >= maxQuantityFor(bookId)}
                      aria-label={`One more ${titleFor(bookId)}`}
                    >
                      +
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <label className="field">
            <span>Add a book</span>
            <select
              value=""
              onChange={(event) => {
                const bookId = event.target.value
                if (bookId) {
                  setLines((previous) => [...previous, { bookId, quantity: 1 }])
                }
              }}
              disabled={bookIds.length >= MAX_BOOKS_PER_ORDER || addableBooks.length === 0}
            >
              <option value="">{addableBooks.length === 0 ? 'No other books in stock' : 'Choose a book...'}</option>
              {addableBooks.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title} ({formatCurrency(book.price)})
                </option>
              ))}
            </select>
          </label>

          {paidPence(order) > 0 && (
            <p className="panel-note">
              {formatCurrency(order.amountPaid ?? 0)} already paid stays on this order. The balance updates after saving.
            </p>
          )}
          {error && <div className="error-banner">{error}</div>}

          <div className="reservation-actions">
            <button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving...' : 'Save changes'}
            </button>
            <button type="button" className="ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export function ReservationsPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<OrderFilter>('open')
  const [search, setSearch] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [paymentDialog, setPaymentDialog] = useState<PaymentDialogState | null>(null)
  const [editingOrder, setEditingOrder] = useState<Reservation | null>(null)
  const [changeOwedOrder, setChangeOwedOrder] = useState<Reservation | null>(null)
  const [deletingOrder, setDeletingOrder] = useState<Reservation | null>(null)
  const { canAdmin } = useAuth()

  const catalogQuery = useQuery({ queryKey: ['catalog'], queryFn: listCatalog })
  const ordersQuery = useQuery({
    queryKey: ['reservations'],
    queryFn: listReservations,
    refetchInterval: RESERVATION_REFRESH_MS,
  })

  const orders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data])

  const counts = useMemo(() => {
    const result = {} as Record<OrderFilter, number>
    for (const { value } of FILTERS) {
      result[value] = orders.filter((order) => matchesFilter(order, value)).length
    }
    return result
  }, [orders])

  const totals = useMemo(() => {
    let toCollect = 0
    let depositsHeld = 0
    let owed = 0

    for (const order of orders) {
      const balance = balancePence(order)
      if (balance < 0) {
        owed += -balance
      } else if (order.status === 'ACTIVE') {
        toCollect += balance
        depositsHeld += paidPence(order)
      }
    }

    return { toCollect, depositsHeld, owed }
  }, [orders])

  const filteredOrders = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)

    return orders.filter((order) => {
      // Searching for a member looks across every order, whatever tab is selected.
      if (words.length === 0) {
        return matchesFilter(order, filter)
      }

      const haystack = [
        order.customerName,
        order.customerEmail,
        order.reservationNo,
        ...(order.items ?? []).map((item) => item.title),
      ]
        .map((value) => String(value ?? '').toLowerCase())
        .join(' ')

      return words.every((word) => haystack.includes(word))
    })
  }, [filter, orders, search])

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['reservations'] }),
      queryClient.invalidateQueries({ queryKey: ['catalog'] }),
    ])
  }

  const completeMutation = useMutation({
    mutationFn: completeReservation,
    onSuccess: async () => {
      toast.success('Order completed.')
      await refreshAll()
    },
    onError: (error) => toast.error(error.message),
  })

  const cancelMutation = useMutation({
    mutationFn: cancelReservation,
    onSuccess: async () => {
      toast.success('Order cancelled. Books are back in stock.')
      await refreshAll()
    },
    onError: (error) => toast.error(error.message),
  })

  const confirmCancel = (order: Reservation) => {
    const paid = paidPence(order)
    const message =
      paid > 0
        ? `Cancel this order for ${String(order.customerName ?? '')}? They have paid ${formatCurrency(fromPence(paid))}, which will show as owed to them until refunded.`
        : `Cancel this order for ${String(order.customerName ?? '')}? The books go back into stock.`

    if (window.confirm(message)) {
      cancelMutation.mutate(String(order.reservationNo ?? ''))
    }
  }

  const reopenMutation = useMutation({
    mutationFn: reopenReservation,
    onSuccess: async () => {
      toast.success('Order re-opened. Its books are held again.')
      await refreshAll()
    },
    onError: (error) => toast.error(error.message),
  })

  const confirmReopen = (order: Reservation) => {
    const copies = (order.items ?? []).reduce((sum, item) => sum + itemQuantity(item), 0)
    const message = `Re-open this order for ${String(order.customerName ?? '')}? ${copies} ${copies === 1 ? 'copy is' : 'copies are'} taken from stock again and the order is held for them as an open order.`

    if (window.confirm(message)) {
      reopenMutation.mutate(String(order.reservationNo ?? ''))
    }
  }

  const isSearching = search.trim().length > 0
  const isBusy = completeMutation.isPending || cancelMutation.isPending || reopenMutation.isPending

  return (
    <section className="panel orders-panel">
      <div className="orders-header">
        <div>
          <h2>Orders &amp; Balances</h2>
          <p className="panel-note">Look up a member to see what they have paid and what is still owed.</p>
        </div>
        <Link className="button-link" to="/admin/sell">
          + New sale
        </Link>
      </div>

      <div className="report-stat-grid">
        <article className="report-stat-card tone-warn">
          <span className="report-stat-label">Still to collect</span>
          <strong>{formatCurrency(fromPence(totals.toCollect))}</strong>
        </article>
        <article className="report-stat-card">
          <span className="report-stat-label">Deposits held</span>
          <strong>{formatCurrency(fromPence(totals.depositsHeld))}</strong>
        </article>
        <article className="report-stat-card tone-info">
          <span className="report-stat-label">Owed to members</span>
          <strong>{formatCurrency(fromPence(totals.owed))}</strong>
        </article>
      </div>

      <div className="orders-search">
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setVisibleCount(PAGE_SIZE)
          }}
          placeholder="Search member name, order number or book"
          aria-label="Search orders"
        />
        <button type="button" className="ghost" onClick={() => ordersQuery.refetch()} disabled={ordersQuery.isFetching}>
          {ordersQuery.isFetching ? '...' : 'Refresh'}
        </button>
      </div>

      <div className="filter-chips" role="tablist" aria-label="Order filters">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={!isSearching && filter === option.value}
            className={`filter-chip${!isSearching && filter === option.value ? ' active' : ''}`}
            onClick={() => {
              setFilter(option.value)
              setSearch('')
              setVisibleCount(PAGE_SIZE)
            }}
          >
            {option.label} <span className="chip-count">{counts[option.value] ?? 0}</span>
          </button>
        ))}
      </div>

      {isSearching && (
        <p className="panel-note">
          {filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'} matching "{search.trim()}" across all
          statuses.
        </p>
      )}
      {ordersQuery.isError && <div className="error-banner">Could not load orders: {ordersQuery.error.message}</div>}
      {ordersQuery.isLoading && <p className="panel-note">Loading orders...</p>}
      {ordersQuery.isSuccess && filteredOrders.length === 0 && <p className="empty-state">No orders here.</p>}

      <div className="order-cards">
        {filteredOrders.slice(0, visibleCount).map((order, index) => {
          const reservationNo = String(order.reservationNo ?? `order-${index}`)
          const status = String(order.status ?? '')
          const balance = balancePence(order)
          const isActive = status === 'ACTIVE'
          const expiryText = getExpiryText(order)
          const payments = order.payments ?? []

          return (
            <article className="order-card" key={reservationNo}>
              <header className="order-card-head">
                <div>
                  <h3>{String(order.customerName ?? '-')}</h3>
                  <small>
                    {reservationNo} · {formatDateTime(order.createdAt)}
                  </small>
                </div>
                <span className={statusClassName(status)}>{statusLabel(status)}</span>
              </header>

              <MoneyStatus order={order} />

              <ul className="order-items">
                {(order.items ?? []).map((item) => {
                  const quantity = itemQuantity(item)

                  return (
                    <li key={item.bookId}>
                      <span>
                        {quantity > 1 && <strong className="qty-tag">{quantity} ×</strong>} {String(item.title ?? item.bookId)}
                      </span>
                      <span>{formatCurrency(item.lineTotal ?? toPence(item.unitPrice) * quantity / 100)}</span>
                    </li>
                  )
                })}
                <li className="order-items-total">
                  <span>Total</span>
                  <span>{formatCurrency(order.totalCost ?? 0)}</span>
                </li>
              </ul>

              {expiryText && <p className="expiry-note">{expiryText}</p>}

              {payments.length > 0 && (
                <details className="payment-history">
                  <summary>
                    {payments.length} {payments.length === 1 ? 'payment' : 'payments'} recorded
                  </summary>
                  <ul>
                    {payments.map((payment, paymentIndex) => (
                      <li key={payment.id ?? paymentIndex}>
                        <span>
                          {formatDateTime(payment.createdAt)} · {String(payment.receivedBy ?? '-')}
                          {payment.note ? ` · ${payment.note}` : ''}
                        </span>
                        <strong className={toPence(payment.amount) < 0 ? 'refund' : ''}>
                          {formatCurrency(payment.amount ?? 0)}
                        </strong>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <div className="order-card-actions">
                {isActive && balance > 0 && (
                  <button type="button" onClick={() => setPaymentDialog({ order, kind: 'payment' })} disabled={isBusy}>
                    Take payment
                  </button>
                )}
                {isActive && balance <= 0 && (
                  <button type="button" onClick={() => completeMutation.mutate(reservationNo)} disabled={isBusy}>
                    Mark collected
                  </button>
                )}
                {balance < 0 && (
                  <button
                    type="button"
                    className={isActive ? 'ghost' : ''}
                    onClick={() => setPaymentDialog({ order, kind: 'refund' })}
                    disabled={isBusy}
                  >
                    Refund {formatCurrency(fromPence(-balance))}
                  </button>
                )}
                {canAdmin && canRecordChangeOwed(order) && (
                  <button type="button" className="ghost" onClick={() => setChangeOwedOrder(order)} disabled={isBusy}>
                    Record change owed
                  </button>
                )}
                {isActive && (
                  <>
                    {canAdmin && (
                      <button type="button" className="ghost" onClick={() => setEditingOrder(order)} disabled={isBusy}>
                        Edit
                      </button>
                    )}
                    <button type="button" className="ghost danger" onClick={() => confirmCancel(order)} disabled={isBusy}>
                      Cancel order
                    </button>
                  </>
                )}
                {canAdmin && (status === 'CANCELLED' || status === 'EXPIRED') && (
                  <button type="button" className="ghost" onClick={() => confirmReopen(order)} disabled={isBusy}>
                    Re-open order
                  </button>
                )}
                {canAdmin && (
                  <button
                    type="button"
                    className="ghost danger order-delete-btn"
                    onClick={() => setDeletingOrder(order)}
                    disabled={isBusy}
                  >
                    Delete order
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {filteredOrders.length > visibleCount && (
        <button type="button" className="ghost show-more" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
          Show more ({filteredOrders.length - visibleCount} hidden)
        </button>
      )}

      {paymentDialog && <PaymentDialog state={paymentDialog} onClose={() => setPaymentDialog(null)} />}
      {changeOwedOrder && <ChangeOwedDialog order={changeOwedOrder} onClose={() => setChangeOwedOrder(null)} />}
      {deletingOrder && <DeleteOrderDialog order={deletingOrder} onClose={() => setDeletingOrder(null)} />}
      {editingOrder && (
        <EditOrderDialog order={editingOrder} catalog={catalogQuery.data ?? []} onClose={() => setEditingOrder(null)} />
      )}
    </section>
  )
}
