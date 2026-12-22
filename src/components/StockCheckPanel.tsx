import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { DeleteBookDialog } from './DeleteBookDialog'
import { clearUnreconciledStock, setBookStockReconciled } from '../lib/api'
import type { Book } from '../types/api'

type Filter = 'all' | 'reconciled' | 'not-reconciled'

interface StockRow {
  id: string
  title: string
  author: string
  stock: number
  reconciled: boolean
}

function toRows(books: Book[]): StockRow[] {
  return books
    .map((book) => ({
      id: String(book.bookId ?? book.id ?? ''),
      title: String(book.title ?? 'Untitled'),
      author: String(book.author ?? ''),
      stock: typeof book.stock === 'number' ? book.stock : 0,
      reconciled: book.stockReconciled !== false,
    }))
    .filter((row) => row.id)
    .sort((left, right) => left.title.localeCompare(right.title))
}

/** Lists every book with a "Reconciled" tick, so Admins can clear stock that never physically arrived. */
export function StockCheckPanel({ books }: { books: Book[] }) {
  const { canAdmin } = useAuth()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [clearing, setClearing] = useState(false)
  const [deleting, setDeleting] = useState<StockRow | null>(null)

  const rows = useMemo(() => toRows(books), [books])
  const notReconciled = rows.filter((row) => !row.reconciled)
  const counts = { all: rows.length, reconciled: rows.length - notReconciled.length, 'not-reconciled': notReconciled.length }

  const term = search.trim().toLowerCase()
  const visible = rows.filter(
    (row) =>
      (filter === 'all' || (filter === 'reconciled') === row.reconciled) &&
      (!term || row.title.toLowerCase().includes(term) || row.author.toLowerCase().includes(term)),
  )

  const tickMutation = useMutation({
    mutationFn: (row: StockRow) => setBookStockReconciled(row.id, !row.reconciled),
    onMutate: (row) => setPendingId(row.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setPendingId(null),
  })

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'reconciled', label: 'Reconciled' },
    { key: 'not-reconciled', label: 'Not reconciled' },
  ]

  return (
    <section className="panel">
      <h2>Stock check</h2>
      <p className="panel-note">
        {canAdmin
          ? 'Untick a book whose stock count does not match what physically arrived. Then clear the stock of the unticked books in one go.'
          : 'Books an Admin has marked as not matching what physically arrived are shown as not reconciled.'}
      </p>

      <div className="stock-check-toolbar">
        <label className="field">
          <span className="sr-only">Search books</span>
          <input
            type="search"
            placeholder="Search title or author"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        {canAdmin && notReconciled.length > 0 && (
          <button type="button" className="ghost danger" onClick={() => setClearing(true)}>
            Clear stock of {notReconciled.length} not reconciled
          </button>
        )}
      </div>

      <div className="filter-chips" role="group" aria-label="Show books">
        {filters.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`filter-chip ${filter === item.key ? 'active' : ''}`}
            aria-pressed={filter === item.key}
            onClick={() => setFilter(item.key)}
          >
            {item.label} <span className="chip-count">{counts[item.key]}</span>
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <table className="stock-check-table">
          <thead>
            <tr>
              <th>Book</th>
              <th className="num">In stock</th>
              <th className="center">Reconciled</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={3}>No books match.</td>
              </tr>
            )}
            {visible.map((row) => (
              <tr key={row.id} className={row.reconciled ? undefined : 'not-reconciled'}>
                <td>
                  <strong>{row.title}</strong>
                  {row.author && <small>{row.author}</small>}
                  {canAdmin && !row.reconciled && (
                    <button type="button" className="link-button danger" onClick={() => setDeleting(row)}>
                      Delete book
                    </button>
                  )}
                </td>
                <td className="num">{row.stock}</td>
                <td className="center">
                  <input
                    type="checkbox"
                    aria-label={`${row.title} reconciled`}
                    checked={row.reconciled}
                    disabled={!canAdmin || pendingId === row.id}
                    onChange={() => tickMutation.mutate(row)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {deleting && <DeleteBookDialog book={deleting} onClose={() => setDeleting(null)} />}
      {clearing && <ClearUnreconciledDialog rows={notReconciled} onClose={() => setClearing(false)} />}
    </section>
  )
}

function ClearUnreconciledDialog({ rows, onClose }: { rows: StockRow[]; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [confirmed, setConfirmed] = useState(false)
  const copies = rows.reduce((sum, row) => sum + row.stock, 0)

  const mutation = useMutation({
    mutationFn: () => clearUnreconciledStock(rows.map((row) => row.id)),
    onSuccess: async (result) => {
      const withOrders = result.books.filter((book) => book.openOrders > 0)
      toast.success(
        `Stock set to 0 for ${result.booksCleared} ${result.booksCleared === 1 ? 'book' : 'books'}, ${result.copiesRemoved} ${result.copiesRemoved === 1 ? 'copy' : 'copies'} removed.` +
          (withOrders.length > 0
            ? ` ${withOrders.length} of them still have open orders: check those in Orders & Balances.`
            : ''),
      )
      await queryClient.invalidateQueries()
      onClose()
    },
  })

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="panel modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Clear stock not reconciled"
        onClick={(event) => event.stopPropagation()}
      >
        <h2>Clear stock not reconciled</h2>
        <p className="panel-note">
          Sets the stock to 0 for {rows.length === 1 ? 'this book' : `these ${rows.length} books`}, {copies}{' '}
          {copies === 1 ? 'copy' : 'copies'} in all. The books
          stay in the list and are marked reconciled, since 0 is now the right count. Orders already taken are not changed.
        </p>

        <ul className="stock-clear-list">
          {rows.map((row) => (
            <li key={row.id}>
              <span>
                {row.title}
                {row.author && <small>{row.author}</small>}
              </span>
              <strong>{row.stock}</strong>
            </li>
          ))}
        </ul>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (confirmed) {
              mutation.mutate()
            }
          }}
        >
          <label className="check-row">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I have checked these against the notes of what actually arrived.</span>
          </label>

          {mutation.isError && <div className="error-banner">{mutation.error.message}</div>}

          <div className="reservation-actions">
            <button type="submit" className="danger-solid" disabled={!confirmed || mutation.isPending}>
              {mutation.isPending ? 'Clearing...' : 'Set stock to 0'}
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
