import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { DeleteBookDialog } from './DeleteBookDialog'
import { correctUnreconciledStock, setBookStockReconciled } from '../lib/api'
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
          ? 'Untick a book whose stock count does not match what physically arrived. Then correct the unticked books in one go: never arrived, or the right count.'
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
            Correct {notReconciled.length} not reconciled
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
      {clearing && <CorrectStockDialog rows={notReconciled} onClose={() => setClearing(false)} />}
    </section>
  )
}

interface Correction {
  neverArrived: boolean
  correctStock: string
}

function CorrectStockDialog({ rows: openingRows, onClose }: { rows: StockRow[]; onClose: () => void }) {
  // The books are fixed when the dialog opens: a catalogue refresh meanwhile (another book
  // unticked elsewhere) must not add a row the form has no entry for.
  const [rows] = useState(openingRows)
  const toast = useToast()
  const queryClient = useQueryClient()
  const [confirmed, setConfirmed] = useState(false)
  const [corrections, setCorrections] = useState<Record<string, Correction>>(() =>
    Object.fromEntries(rows.map((row) => [row.id, { neverArrived: true, correctStock: String(row.stock) }])),
  )

  const update = (id: string, change: Partial<Correction>) =>
    setCorrections((current) => ({ ...current, [id]: { ...current[id], ...change } }))

  const parsed = rows.map((row) => {
    const entry = corrections[row.id]
    const count = Number(entry.correctStock)
    const valid = entry.neverArrived || (entry.correctStock.trim() !== '' && Number.isInteger(count) && count >= 0)
    const correct = entry.neverArrived ? 0 : count
    return { row, entry, valid, correct, difference: valid ? correct - row.stock : 0 }
  })
  const allValid = parsed.every((item) => item.valid)

  const mutation = useMutation({
    mutationFn: () =>
      correctUnreconciledStock(
        parsed.map(({ row, entry, correct }) =>
          entry.neverArrived ? { bookId: row.id, neverArrived: true } : { bookId: row.id, neverArrived: false, correctStock: correct },
        ),
      ),
    onSuccess: async (result) => {
      const onOrders = result.books.filter((book) => book.neverArrived && book.copiesOnOrders > 0)
      toast.success(
        `Stock corrected for ${result.booksCorrected} ${result.booksCorrected === 1 ? 'book' : 'books'}` +
          ` (${result.neverArrived} never arrived). See Reports > Stock check.` +
          (onOrders.length > 0
            ? ` ${onOrders.length} that never arrived ${onOrders.length === 1 ? 'is' : 'are'} on orders: check those in Orders & Balances.`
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
        aria-label="Correct stock not reconciled"
        onClick={(event) => event.stopPropagation()}
      >
        <h2>Correct stock not reconciled</h2>
        <p className="panel-note">
          For each book, tick <strong>Never arrived</strong> (stock goes to 0) or enter the right stock count. Each change is
          recorded under Reports &gt; Stock check, and the books are ticked as reconciled again. Orders already taken are not
          changed.
        </p>

        <ul className="stock-correct-list">
          {parsed.map(({ row, entry, valid, correct, difference }) => (
            <li key={row.id}>
              <div className="stock-correct-book">
                <span>
                  {row.title}
                  {row.author && <small>{row.author}</small>}
                </span>
                <small>
                  In system: <strong>{row.stock}</strong>
                  {valid && difference !== 0 && (
                    <span className={difference < 0 ? 'diff-down' : 'diff-up'}>
                      {' '}
                      → {correct} ({difference > 0 ? '+' : ''}
                      {difference})
                    </span>
                  )}
                </small>
              </div>
              <div className="stock-correct-inputs">
                <label className="check-row compact">
                  <input
                    type="checkbox"
                    aria-label={`${row.title} never arrived`}
                    checked={entry.neverArrived}
                    onChange={(event) => update(row.id, { neverArrived: event.target.checked })}
                  />
                  <span>Never arrived</span>
                </label>
                {!entry.neverArrived && (
                  <label className="stock-correct-count">
                    <span>Right count</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      aria-label={`${row.title} right stock count`}
                      aria-invalid={!valid}
                      value={entry.correctStock}
                      onChange={(event) => update(row.id, { correctStock: event.target.value })}
                    />
                  </label>
                )}
              </div>
            </li>
          ))}
        </ul>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (confirmed && allValid) {
              mutation.mutate()
            }
          }}
        >
          <label className="check-row">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I have checked these against the notes of what actually arrived.</span>
          </label>

          {!allValid && <div className="error-banner">Enter a whole number of 0 or more for each right count.</div>}
          {mutation.isError && <div className="error-banner">{mutation.error.message}</div>}

          <div className="reservation-actions">
            <button type="submit" className="danger-solid" disabled={!confirmed || !allValid || mutation.isPending}>
              {mutation.isPending ? 'Saving...' : 'Save corrections'}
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
