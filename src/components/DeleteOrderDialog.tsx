import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useToast } from '../hooks/useToast'
import { formatCurrency } from '../lib/currency'
import { deleteReservation } from '../lib/api'
import { fromPence, toPence } from '../lib/money'
import type { Reservation } from '../types/api'

/**
 * Admin and Super only. Removes an order recorded by mistake, so it no longer counts in sales or cash.
 * A copy is kept under Reports > Archives with the reason.
 */
export function DeleteOrderDialog({ order, onClose }: { order: Reservation; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const reservationNo = String(order.reservationNo ?? '')
  const status = String(order.status ?? '')
  const holdsStock = status === 'ACTIVE' || status === 'PAID'
  const copies = (order.items ?? []).reduce((sum, item) => sum + (Number(item.quantity) || 1), 0)
  const paid = (order.payments ?? []).reduce((sum, payment) => sum + toPence(payment.amount), 0)
  const [reason, setReason] = useState('')
  // An open order's books are usually still on the shelf. A paid order's book has left, or (as when a title was
  // entered but was not there) never existed, so the default is to leave stock alone.
  const [returnToStock, setReturnToStock] = useState(status === 'ACTIVE')
  const [confirmed, setConfirmed] = useState(false)

  const mutation = useMutation({
    mutationFn: () => deleteReservation(reservationNo, { reason: reason.trim(), returnToStock: holdsStock && returnToStock }),
    onSuccess: async (result) => {
      toast.success(
        `Order ${reservationNo} deleted.${result.copiesReturnedToStock ? ` ${result.copiesReturnedToStock} back in stock.` : ''} A copy is kept under Reports > Archives.`,
      )
      await queryClient.invalidateQueries()
      onClose()
    },
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (confirmed && reason.trim().length >= 3) {
      mutation.mutate()
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="panel modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Delete order ${reservationNo}`}
        onClick={(event) => event.stopPropagation()}
      >
        <h2>Delete order</h2>
        <p className="panel-note">
          <strong>{String(order.customerName ?? '')}</strong> · {reservationNo}
          <br />
          {(order.items ?? []).map((item) => `${Number(item.quantity) > 1 ? `${item.quantity} × ` : ''}${item.title}`).join(', ')}
        </p>

        <p className="money-callout balance-due">
          Use this only for an order recorded by mistake.
          <small>
            It is removed from sales and cash reports
            {paid !== 0 ? `, including ${formatCurrency(fromPence(paid))} recorded as paid` : ''}. A copy is kept under
            Reports &gt; Archives with your reason. To undo a genuine sale, cancel or refund it instead.
          </small>
        </p>

        <form onSubmit={submit}>
          <label className="field">
            <span>Reason</span>
            <input
              value={reason}
              maxLength={200}
              placeholder="e.g. Book not physically available; re-entered correctly"
              onChange={(event) => setReason(event.target.value)}
              required
            />
          </label>

          {holdsStock && (
            <label className="check-row">
              <input type="checkbox" checked={returnToStock} onChange={(event) => setReturnToStock(event.target.checked)} />
              <span>
                Put {copies === 1 ? 'the copy' : `the ${copies} copies`} back in stock
                <small>Leave unticked if the book was never physically there, so stock is not overstated.</small>
              </span>
            </label>
          )}

          <label className="check-row">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I understand this order will be deleted.</span>
          </label>

          {mutation.isError && <div className="error-banner">{mutation.error.message}</div>}

          <div className="reservation-actions">
            <button
              type="submit"
              className="danger-solid"
              disabled={!confirmed || reason.trim().length < 3 || mutation.isPending}
            >
              {mutation.isPending ? 'Deleting...' : 'Delete order'}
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
