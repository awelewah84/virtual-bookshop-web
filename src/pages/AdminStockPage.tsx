import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { StockCheckPanel } from '../components/StockCheckPanel'
import { useToast } from '../hooks/useToast'
import { createRestockRequest, listCatalog, listRestockRequests, updateBookStock } from '../lib/api'
import { createRestockSchema, updateStockSchema, type CreateRestockSchema, type UpdateStockSchema } from '../lib/schemas'

function formatDate(value: unknown): string {
  if (!value) {
    return '-'
  }
  const date = new Date(String(value))
  return Number.isNaN(date.getTime())
    ? '-'
    : date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function AdminStockPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const catalogQuery = useQuery({ queryKey: ['catalog'], queryFn: listCatalog })
  const restockQuery = useQuery({ queryKey: ['restock'], queryFn: listRestockRequests })

  const books = useMemo(
    () =>
      (catalogQuery.data ?? [])
        .map((book) => ({
          id: String(book.bookId ?? book.id ?? ''),
          title: String(book.title ?? 'Untitled'),
          author: String(book.author ?? ''),
          stock: typeof book.stock === 'number' ? book.stock : 0,
        }))
        .filter((book) => book.id)
        .sort((left, right) => left.title.localeCompare(right.title)),
    [catalogQuery.data],
  )

  const stockForm = useForm<UpdateStockSchema>({
    resolver: zodResolver(updateStockSchema),
    defaultValues: { bookId: '', stock: 0 },
  })

  const restockForm = useForm<CreateRestockSchema>({
    resolver: zodResolver(createRestockSchema),
    defaultValues: { customerName: '', customerEmail: '', bookId: '' },
  })

  const stockMutation = useMutation({
    mutationFn: async (values: UpdateStockSchema) => updateBookStock(values.bookId, { stock: values.stock }),
    onSuccess: async () => {
      stockForm.reset({ bookId: '', stock: 0 })
      toast.success('Stock updated.')
      // New stock can also mark waiting requests as ready.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['restock'] }),
      ])
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })

  const restockMutation = useMutation({
    mutationFn: async (values: CreateRestockSchema) => {
      const book = books.find((candidate) => candidate.id === values.bookId)
      if (!book) {
        throw new Error('Select a book')
      }

      return createRestockRequest({
        customerName: values.customerName.trim(),
        customerEmail: values.customerEmail?.trim() || undefined,
        bookId: book.id,
        bookTitle: book.title,
        author: book.author || undefined,
      })
    },
    onSuccess: async () => {
      restockForm.reset({ customerName: '', customerEmail: '', bookId: '' })
      toast.success('Request saved.')
      await queryClient.invalidateQueries({ queryKey: ['restock'] })
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })

  const requests = restockQuery.data ?? []

  return (
    <div className="panel-grid">
      <section className="panel">
        <h2>Stock</h2>
        <p className="panel-note">Correct a stock count, or note a member who wants a book that has run out.</p>

        <div className="stock-forms-grid">
          <div>
            <h3>Update stock</h3>
            <p className="panel-note">Sets the number of copies on the shelf for one title.</p>

            <form onSubmit={stockForm.handleSubmit((values) => stockMutation.mutate(values))}>
              <label className="field">
                <span>Book</span>
                <select
                  {...stockForm.register('bookId', {
                    onChange: (event) => {
                      const book = books.find((candidate) => candidate.id === event.target.value)
                      stockForm.setValue('stock', book?.stock ?? 0)
                    },
                  })}
                >
                  <option value="">Select a book</option>
                  {books.map((book) => (
                    <option key={book.id} value={book.id}>
                      {book.title} ({book.stock} in stock)
                    </option>
                  ))}
                </select>
                <small>{stockForm.formState.errors.bookId?.message ?? ''}</small>
              </label>

              <label className="field">
                <span>New stock count</span>
                <input type="number" inputMode="numeric" min={0} {...stockForm.register('stock', { valueAsNumber: true })} />
                <small>{stockForm.formState.errors.stock?.message ?? ''}</small>
              </label>

              <button type="submit" disabled={stockMutation.isPending}>
                {stockMutation.isPending ? 'Updating...' : 'Update stock'}
              </button>
              {stockMutation.isError && <div className="error-banner">{stockMutation.error.message}</div>}
            </form>
          </div>

          <div>
            <h3>Out-of-stock request</h3>
            <p className="panel-note">
              A member wants a book that has run out. The request is marked ready when the book is back in stock.
            </p>

            <form onSubmit={restockForm.handleSubmit((values) => restockMutation.mutate(values))}>
              <label className="field">
                <span>Member's name</span>
                <input type="text" autoComplete="off" {...restockForm.register('customerName')} />
                <small>{restockForm.formState.errors.customerName?.message ?? ''}</small>
              </label>

              <label className="field">
                <span>Email (optional)</span>
                <input type="email" autoComplete="off" {...restockForm.register('customerEmail')} />
                <small>{restockForm.formState.errors.customerEmail?.message ?? ''}</small>
              </label>

              <label className="field">
                <span>Book wanted</span>
                <select {...restockForm.register('bookId')}>
                  <option value="">Select a book</option>
                  {books.map((book) => (
                    <option key={book.id} value={book.id}>
                      {book.title}
                      {book.stock <= 0 ? ' (out of stock)' : ` (${book.stock} in stock)`}
                    </option>
                  ))}
                </select>
                <small>{restockForm.formState.errors.bookId?.message ?? ''}</small>
              </label>

              <button type="submit" disabled={restockMutation.isPending}>
                {restockMutation.isPending ? 'Saving...' : 'Save request'}
              </button>
              {restockMutation.isError && <div className="error-banner">{restockMutation.error.message}</div>}
            </form>
          </div>
        </div>

        <h2>Requests</h2>
        <p className="panel-note">Members waiting for a book, newest first.</p>

        {restockQuery.isError && <div className="error-banner">Could not load requests: {restockQuery.error.message}</div>}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Book</th>
                <th>Status</th>
                <th>Requested</th>
              </tr>
            </thead>
            <tbody>
              {requests.length === 0 && (
                <tr>
                  <td colSpan={4}>No requests yet.</td>
                </tr>
              )}

              {requests.map((request, index) => {
                const isReady = request.status === 'NOTIFIED'

                return (
                  <tr key={String(request.id ?? index)}>
                    <td>
                      <strong>{String(request.customerName ?? '-')}</strong>
                      {request.customerEmail && <small>{request.customerEmail}</small>}
                    </td>
                    <td>
                      {String(request.bookTitle ?? '-')}
                      {request.author && <small>{request.author}</small>}
                    </td>
                    <td>
                      <span className={`status-badge ${isReady ? 'status-active' : 'status-waiting'}`}>
                        {isReady ? 'Back in stock' : 'Waiting'}
                      </span>
                    </td>
                    <td>{formatDate(request.createdAt)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <StockCheckPanel books={catalogQuery.data ?? []} />
    </div>
  )
}
