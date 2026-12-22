import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useToast } from '../hooks/useToast'
import { archiveAndClearSales, getSalesClearPreview } from '../lib/api'
import { formatCurrency } from '../lib/currency'

function defaultLabel(): string {
  return `Sales up to ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`
}

export function ClearReportDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [label, setLabel] = useState(defaultLabel)
  const [confirmed, setConfirmed] = useState(false)
  const previewQuery = useQuery({ queryKey: ['sales-clear-preview'], queryFn: getSalesClearPreview, gcTime: 0 })
  const preview = previewQuery.data

  const mutation = useMutation({
    mutationFn: () => archiveAndClearSales(label),
    onSuccess: async (archive) => {
      toast.success(`Archived ${archive.ordersCount ?? 0} orders. Reports now start from zero.`)
      await queryClient.invalidateQueries()
      onClose()
    },
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (confirmed) {
      mutation.mutate()
    }
  }

  const nothingToClear = preview !== undefined && preview.ordersCount === 0 && preview.restockRequestsCount === 0 && preview.stockChecksCount === 0

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="panel modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Clear previous report"
        onClick={(event) => event.stopPropagation()}
      >
        <h2>Clear previous report</h2>
        <p className="panel-note">
          Saves a dated copy of all orders, payments and stock figures under Archives, then clears them so reports start
          from zero. Books and their stock stay as they are.
        </p>

        {previewQuery.isLoading && <p className="panel-note">Checking what is recorded...</p>}
        {previewQuery.isError && <div className="error-banner">{previewQuery.error.message}</div>}

        {preview && (
          <dl className="money-summary">
            <div>
              <dt>Orders</dt>
              <dd>{preview.ordersCount}</dd>
            </div>
            <div>
              <dt>Payments</dt>
              <dd>{preview.paymentsCount}</dd>
            </div>
            <div>
              <dt>Requests</dt>
              <dd>{preview.restockRequestsCount}</dd>
            </div>
            {preview.stockChecksCount > 0 && (
              <div>
                <dt>Stock checks</dt>
                <dd>{preview.stockChecksCount}</dd>
              </div>
            )}
          </dl>
        )}

        {preview && preview.openOrdersCount > 0 && (
          <p className="money-callout balance-due">
            <strong>{preview.openOrdersCount}</strong> {preview.openOrdersCount === 1 ? 'order is' : 'orders are'} still open
            <small>
              They will be closed and their books put back in stock.
              {preview.depositsHeld > 0 &&
                ` ${formatCurrency(preview.depositsHeld)} in deposits is held on them: settle with those members first.`}
            </small>
          </p>
        )}

        {nothingToClear ? (
          <>
            <p className="empty-state">Nothing to clear. No orders or requests are recorded.</p>
            <button type="button" className="ghost" onClick={onClose}>
              Close
            </button>
          </>
        ) : (
          <form onSubmit={submit}>
            <label className="field">
              <span>Name for the archive</span>
              <input type="text" value={label} maxLength={120} onChange={(event) => setLabel(event.target.value)} />
            </label>

            <label className="check-row">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              <span>I understand the current orders and payments will be moved to the archive.</span>
            </label>

            {mutation.isError && <div className="error-banner">{mutation.error.message}</div>}

            <div className="reservation-actions">
              <button type="submit" disabled={!confirmed || mutation.isPending || !preview}>
                {mutation.isPending ? 'Archiving...' : 'Archive and clear'}
              </button>
              <button type="button" className="ghost" onClick={onClose}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
