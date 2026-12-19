import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from '../hooks/useToast'
import { createQuickSale, listCatalog } from '../lib/api'
import { formatCurrency } from '../lib/currency'
import { fromPence, parseMoneyToPence, toPence } from '../lib/money'
import type { Reservation } from '../types/api'

type PayMode = 'full' | 'deposit' | 'reserve'

const MAX_BOOKS_PER_SALE = 30
const MAX_COPIES_PER_TITLE = 50

type BasketLine = { bookId: string; quantity: number }

const PAY_MODES: Array<{ value: PayMode; label: string; hint: string }> = [
  { value: 'full', label: 'Paid in full', hint: 'Member pays now and takes the books.' },
  { value: 'deposit', label: 'Deposit', hint: 'Part payment now, balance to complete later.' },
  { value: 'reserve', label: 'Reserve only', hint: 'Hold the books, nothing paid yet.' },
]

export function SellPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const basketRef = useRef<HTMLElement | null>(null)
  const catalogQuery = useQuery({ queryKey: ['catalog'], queryFn: listCatalog })

  const [query, setQuery] = useState('')
  const [basketLines, setBasketLines] = useState<BasketLine[]>([])
  const [customerName, setCustomerName] = useState('')
  const [payMode, setPayMode] = useState<PayMode>('full')
  const [depositText, setDepositText] = useState('')
  const [cashText, setCashText] = useState('')
  // Ticked when the desk can't hand the change back now: the shop then owes it to the member.
  const [owesChange, setOwesChange] = useState(false)
  const [formError, setFormError] = useState('')
  const [lastSale, setLastSale] = useState<Reservation | null>(null)

  const [basketInView, setBasketInView] = useState(false)

  // The floating "Checkout" bar is only useful while the basket is off screen.
  useEffect(() => {
    const element = basketRef.current
    if (!element || typeof IntersectionObserver === 'undefined') {
      return
    }

    const observer = new IntersectionObserver(([entry]) => setBasketInView(entry.isIntersecting), { threshold: 0.15 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const books = useMemo(
    () =>
      (catalogQuery.data ?? [])
        .map((book) => ({
          id: String(book.bookId ?? book.id ?? ''),
          title: String(book.title ?? 'Untitled'),
          author: String(book.author ?? ''),
          stock: typeof book.stock === 'number' ? book.stock : 0,
          pricePence: toPence(book.price),
        }))
        .filter((book) => book.id)
        .sort((left, right) => left.title.localeCompare(right.title)),
    [catalogQuery.data],
  )

  const visibleBooks = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      return books
    }

    return books.filter((book) => {
      const haystack = `${book.title} ${book.author}`.toLowerCase()
      return words.every((word) => haystack.includes(word))
    })
  }, [books, query])

  const basket = useMemo(
    () =>
      basketLines.flatMap((line) => {
        const book = books.find((candidate) => candidate.id === line.bookId)
        return book ? [{ ...book, quantity: line.quantity }] : []
      }),
    [basketLines, books],
  )

  const quantityInBasket = (bookId: string) => basketLines.find((line) => line.bookId === bookId)?.quantity ?? 0
  const copiesCount = basket.reduce((sum, book) => sum + book.quantity, 0)
  const totalPence = basket.reduce((sum, book) => sum + book.pricePence * book.quantity, 0)
  const depositPence = parseMoneyToPence(depositText)
  const cashPence = parseMoneyToPence(cashText)
  const changePence = payMode === 'full' && cashPence !== null ? cashPence - totalPence : null

  /** Adds one copy (delta 1) or takes one away (delta -1); a line at zero leaves the basket. */
  const changeQuantity = (bookId: string, stock: number, delta: number) => {
    setFormError('')
    setLastSale(null)

    const current = quantityInBasket(bookId)
    const next = current + delta

    if (delta > 0) {
      if (next > stock) {
        toast.error(stock <= 0 ? 'This book is out of stock.' : `Only ${stock} in stock.`)
        return
      }
      if (next > MAX_COPIES_PER_TITLE) {
        toast.error(`Maximum ${MAX_COPIES_PER_TITLE} copies of one title per sale.`)
        return
      }
      if (current === 0 && basketLines.length >= MAX_BOOKS_PER_SALE) {
        toast.error(`Maximum ${MAX_BOOKS_PER_SALE} different titles per sale.`)
        return
      }
    }

    setBasketLines((previous) => {
      if (next <= 0) {
        return previous.filter((line) => line.bookId !== bookId)
      }
      if (current === 0) {
        return [...previous, { bookId, quantity: next }]
      }
      return previous.map((line) => (line.bookId === bookId ? { ...line, quantity: next } : line))
    })
  }

  const removeLine = (bookId: string) => {
    setFormError('')
    setBasketLines((previous) => previous.filter((line) => line.bookId !== bookId))
  }

  const resetSale = () => {
    setBasketLines([])
    setCustomerName('')
    setPayMode('full')
    setDepositText('')
    setCashText('')
    setOwesChange(false)
    setFormError('')
    setQuery('')
  }

  const saleMutation = useMutation({
    mutationFn: createQuickSale,
    onSuccess: async (reservation) => {
      resetSale()
      setLastSale(reservation)
      const owed = typeof reservation.balanceDue === 'number' && reservation.balanceDue < 0
      toast.success(
        owed
          ? `Sale completed. ${formatCurrency(Math.abs(reservation.balanceDue ?? 0))} change owed to the member.`
          : reservation.status === 'PAID'
            ? 'Sale completed.'
            : 'Order saved.',
      )
      // Reports keep their own copies of stock and cash figures, so refresh those too.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['reservations'] }),
        queryClient.invalidateQueries({ queryKey: ['stock-sales-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['sales-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['cash-summary'] }),
      ])
    },
    onError: async (error) => {
      setFormError(error.message)
      // Stock may have moved on another steward's device.
      await queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
  })

  const submitSale = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError('')

    if (basket.length === 0) {
      setFormError('Add at least one book.')
      return
    }

    const name = customerName.trim()
    let amountPaidPence = 0
    let note: string | undefined

    if (payMode === 'full') {
      if (changePence !== null && changePence < 0) {
        setFormError('Cash handed over is less than the total. Use Deposit for a part payment.')
        return
      }

      const hasChange = cashPence !== null && changePence !== null && changePence > 0
      if (hasChange && owesChange) {
        if (name.length < 2) {
          setFormError("Enter the member's name so the change owed can be paid back later.")
          return
        }
        // Record every penny received; the server then shows the change as owed to the member.
        amountPaidPence = cashPence
        note = `Cash ${formatCurrency(fromPence(cashPence))}, change ${formatCurrency(fromPence(changePence))} owed`
      } else {
        amountPaidPence = totalPence
        if (hasChange) {
          note = `Cash ${formatCurrency(fromPence(cashPence))}, change ${formatCurrency(fromPence(changePence))} given`
        }
      }
    } else {
      if (name.length < 2) {
        setFormError("Enter the member's name so the order can be found later.")
        return
      }

      if (payMode === 'deposit') {
        if (depositPence === null || depositPence <= 0) {
          setFormError('Enter the deposit amount, for example 5 or 5.50.')
          return
        }
        if (depositPence >= totalPence) {
          setFormError('Deposit covers the whole total. Choose "Paid in full" instead.')
          return
        }
        amountPaidPence = depositPence
        note = 'Deposit'
      }
    }

    saleMutation.mutate({
      customerName: name || undefined,
      items: basket.map((book) => ({ bookId: book.id, quantity: book.quantity })),
      amountPaid: fromPence(amountPaidPence),
      note,
    })
  }

  const submitLabel = saleMutation.isPending
    ? 'Saving...'
    : payMode === 'full'
      ? `Complete sale · ${formatCurrency(fromPence(totalPence))}`
      : payMode === 'deposit'
        ? `Take deposit${depositPence ? ` · ${formatCurrency(fromPence(depositPence))}` : ''}`
        : 'Reserve books'

  const lastSaleBalance = typeof lastSale?.balanceDue === 'number' ? lastSale.balanceDue : 0
  const owingChange = payMode === 'full' && owesChange && changePence !== null && changePence > 0

  return (
    <div className="sell-layout">
      <section className="panel sell-books-panel">
        <div className="section-header">
          <h2>Quick Sale</h2>
          <p className="panel-note">Tap a book to add it. Tap again for another copy.</p>
        </div>

        <div className="sell-search">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search title or author"
            aria-label="Search books"
            autoFocus
          />
          <button type="button" className="ghost" onClick={() => catalogQuery.refetch()} disabled={catalogQuery.isFetching}>
            {catalogQuery.isFetching ? '...' : 'Refresh'}
          </button>
        </div>

        {catalogQuery.isError && <div className="error-banner">Could not load books: {catalogQuery.error.message}</div>}
        {catalogQuery.isLoading && <p className="panel-note">Loading books...</p>}
        {catalogQuery.isSuccess && books.length === 0 && (
          <p className="panel-note">
            No books loaded yet. Add them under <Link to="/admin/catalog">Books</Link>.
          </p>
        )}
        {books.length > 0 && visibleBooks.length === 0 && <p className="panel-note">No books match "{query}".</p>}

        <ul className="sell-book-list">
          {visibleBooks.map((book) => {
            const inBasketCount = quantityInBasket(book.id)
            const inBasket = inBasketCount > 0
            const outOfStock = book.stock <= 0
            const noneLeftToAdd = inBasketCount >= book.stock

            return (
              <li key={book.id}>
                <button
                  type="button"
                  className={`sell-book${inBasket ? ' in-basket' : ''}${outOfStock ? ' sold-out' : ''}`}
                  onClick={() => changeQuantity(book.id, book.stock, 1)}
                  disabled={outOfStock}
                  aria-label={`Add ${book.title}${inBasket ? `, ${inBasketCount} in basket` : ''}`}
                >
                  <span className="sell-book-main">
                    <strong>{book.title}</strong>
                    <small>{book.author}</small>
                  </span>
                  <span className="sell-book-meta">
                    <strong>{formatCurrency(fromPence(book.pricePence))}</strong>
                    <small className={outOfStock ? 'stock-none' : book.stock <= 3 ? 'stock-low' : ''}>
                      {outOfStock ? 'Out of stock' : noneLeftToAdd ? 'All in basket' : `${book.stock - inBasketCount} left`}
                    </small>
                  </span>
                  <span className="sell-book-check" aria-hidden="true">
                    {inBasket ? inBasketCount : '+'}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="panel sell-basket-panel" ref={basketRef} id="basket">
        {lastSale && (
          <div className={`sale-receipt${lastSaleBalance !== 0 ? ' has-balance' : ''}`} role="status">
            <strong>{lastSale.status === 'PAID' ? 'Sale completed' : 'Order saved'}</strong>
            <span>
              {String(lastSale.customerName ?? '')} · {String(lastSale.reservationNo ?? '')}
            </span>
            <span>
              Paid {formatCurrency(lastSale.amountPaid ?? 0)}
              {lastSaleBalance > 0 && ` · ${formatCurrency(lastSaleBalance)} still to pay`}
              {lastSaleBalance < 0 && ` · ${formatCurrency(Math.abs(lastSaleBalance))} change owed to member`}
            </span>
          </div>
        )}

        <div className="section-header">
          <h2>Basket</h2>
          <p className="panel-note">
            {basket.length === 0 ? 'No books added yet.' : `${copiesCount} ${copiesCount === 1 ? 'book' : 'books'}`}
          </p>
        </div>

        <form onSubmit={submitSale}>
          {basket.length > 0 && (
            <ul className="basket-list">
              {basket.map((book) => (
                <li key={book.id}>
                  <span>
                    <strong>{book.title}</strong>
                    <small>
                      {book.quantity > 1
                        ? `${book.quantity} × ${formatCurrency(fromPence(book.pricePence))} = ${formatCurrency(fromPence(book.pricePence * book.quantity))}`
                        : formatCurrency(fromPence(book.pricePence))}
                    </small>
                  </span>
                  <span className="qty-stepper">
                    <button
                      type="button"
                      className="ghost icon-btn"
                      onClick={() => (book.quantity <= 1 ? removeLine(book.id) : changeQuantity(book.id, book.stock, -1))}
                      aria-label={book.quantity <= 1 ? `Remove ${book.title}` : `One fewer ${book.title}`}
                    >
                      {book.quantity <= 1 ? '×' : '−'}
                    </button>
                    <output aria-label="Copies">{book.quantity}</output>
                    <button
                      type="button"
                      className="ghost icon-btn"
                      onClick={() => changeQuantity(book.id, book.stock, 1)}
                      disabled={book.quantity >= book.stock}
                      aria-label={`One more ${book.title}`}
                    >
                      +
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="basket-total">
            <span>Total</span>
            <strong>{formatCurrency(fromPence(totalPence))}</strong>
          </div>

          <div className="segmented" role="radiogroup" aria-label="Payment">
            {PAY_MODES.map((mode) => (
              <button
                key={mode.value}
                type="button"
                role="radio"
                aria-checked={payMode === mode.value}
                className={payMode === mode.value ? 'active' : ''}
                onClick={() => {
                  setPayMode(mode.value)
                  setFormError('')
                }}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <p className="panel-note segmented-hint">{PAY_MODES.find((mode) => mode.value === payMode)?.hint}</p>

          <label className="field">
            <span>{payMode === 'full' && !owingChange ? "Member's name (optional)" : "Member's name"}</span>
            <input
              type="text"
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder={payMode === 'full' ? 'Walk-in customer' : 'Jane Doe'}
              autoComplete="off"
            />
          </label>

          {payMode === 'deposit' && (
            <>
              <label className="field">
                <span>Deposit paid (£)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={depositText}
                  onChange={(event) => setDepositText(event.target.value)}
                  placeholder="0.00"
                  autoComplete="off"
                />
              </label>
              {depositPence !== null && depositPence > 0 && depositPence < totalPence && (
                <p className="money-callout balance-due">
                  Balance to complete: <strong>{formatCurrency(fromPence(totalPence - depositPence))}</strong>
                </p>
              )}
            </>
          )}

          {payMode === 'full' && (
            <>
              <label className="field">
                <span>Cash handed over (£, optional)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={cashText}
                  onChange={(event) => setCashText(event.target.value)}
                  placeholder="Works out the change"
                  autoComplete="off"
                />
              </label>
              {changePence !== null && changePence > 0 && basket.length > 0 && (
                <>
                  <label className="check-row">
                    <input type="checkbox" checked={owesChange} onChange={(event) => setOwesChange(event.target.checked)} />
                    <span>Can't give change now — the shop owes it to the member</span>
                  </label>
                  {owesChange ? (
                    <p className="money-callout owed-to-member">
                      Change owed to member: <strong>{formatCurrency(fromPence(changePence))}</strong>
                      <small>Pay it back later from Orders → Owed to member.</small>
                    </p>
                  ) : (
                    <p className="money-callout change-due">
                      Change to give: <strong>{formatCurrency(fromPence(changePence))}</strong>
                    </p>
                  )}
                </>
              )}
            </>
          )}

          {formError && <div className="error-banner">{formError}</div>}

          <button type="submit" className="btn-large" disabled={saleMutation.isPending || basket.length === 0}>
            {submitLabel}
          </button>
          {basket.length > 0 && (
            <button type="button" className="ghost" onClick={resetSale} disabled={saleMutation.isPending}>
              Clear basket
            </button>
          )}
        </form>
      </section>

      {basket.length > 0 && !basketInView && (
        <button
          type="button"
          className="mobile-basket-bar"
          onClick={() => basketRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        >
          <span>
            {copiesCount} {copiesCount === 1 ? 'book' : 'books'} · {formatCurrency(fromPence(totalPence))}
          </span>
          <strong>Checkout ↓</strong>
        </button>
      )}
    </div>
  )
}
