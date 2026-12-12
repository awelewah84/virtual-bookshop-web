import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useToast } from '../hooks/useToast'
import {
  createBook,
  getHealth,
  importCatalogFromExcel,
  listCatalog,
  listReservations,
  listRestockRequests,
  updateBook,
  updateBookStock,
} from '../lib/api'
import { formatCurrency } from '../lib/currency'
import { createBookSchema, type CreateBookSchema } from '../lib/schemas'
import { BookTable } from '../components/BookTable'
import { useAuth } from '../hooks/useAuth'
import { BookThumbnail } from '../components/BookThumbnail'
import { BulkCoverDialog } from '../components/BulkCoverDialog'
import { StoreCoverPanel } from '../components/StoreCoverPanel'

const bookFieldMeta: Array<{ name: keyof CreateBookSchema; label: string; type: string }> = [
  { name: 'title', label: 'Title', type: 'text' },
  { name: 'author', label: 'Author', type: 'text' },
  { name: 'price', label: 'Price', type: 'number' },
  { name: 'stock', label: 'Initial Stock', type: 'number' },
]

export function CatalogPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const healthQuery = useQuery({ queryKey: ['health'], queryFn: getHealth })
  const catalogQuery = useQuery({ queryKey: ['catalog'], queryFn: listCatalog })
  const reservationsQuery = useQuery({ queryKey: ['reservations'], queryFn: listReservations })
  const restockQuery = useQuery({ queryKey: ['restock'], queryFn: listRestockRequests })
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null)
  const [stockDraft, setStockDraft] = useState<number>(0)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [createThumbnail, setCreateThumbnail] = useState<File | null>(null)
  const [updateThumbnail, setUpdateThumbnail] = useState<File | null>(null)
  const excelInputRef = useRef<HTMLInputElement | null>(null)
  const [isReloadOpen, setIsReloadOpen] = useState(false)
  const { canAdmin } = useAuth()
  const [reloadFile, setReloadFile] = useState<File | null>(null)
  const [replaceAll, setReplaceAll] = useState(false)
  const [fetchCoversAfter, setFetchCoversAfter] = useState(true)
  const [autoSearchBookId, setAutoSearchBookId] = useState('')
  const [bulkCovers, setBulkCovers] = useState<'closed' | 'open' | 'auto'>('closed')

  const selectedBook = useMemo(() => {
    if (!selectedBookId) {
      return null
    }

    return (catalogQuery.data ?? []).find((book) => {
      const id = String(book.bookId ?? book.id ?? '')
      return id === selectedBookId
    })
  }, [catalogQuery.data, selectedBookId])

  const form = useForm<CreateBookSchema>({
    resolver: zodResolver(createBookSchema),
    defaultValues: {
      title: '',
      author: '',
      price: 18.99,
      stock: 10,
    },
  })

  const createBookMutation = useMutation({
    mutationFn: createBook,
    onSuccess: async () => {
      form.reset()
      setCreateThumbnail(null)
      setIsCreateOpen(false)
      toast.success('Book created successfully.')
      await queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })

  const updateStockMutation = useMutation({
    mutationFn: async (payload: { bookId: string; stock: number }) => updateBookStock(payload.bookId, { stock: payload.stock }),
    onSuccess: async () => {
      toast.success('Book stock updated.')
      await queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })

  const updateThumbnailMutation = useMutation({
    mutationFn: async (payload: { bookId: string; thumbnail: File }) => updateBook(payload.bookId, { thumbnail: payload.thumbnail }),
    onSuccess: async () => {
      setUpdateThumbnail(null)
      toast.success('Thumbnail uploaded successfully.')
      await queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })

  const importCatalogMutation = useMutation({
    mutationFn: async (payload: { file: File; replace: boolean }) =>
      importCatalogFromExcel(payload.file, { replace: payload.replace }),
    onSuccess: async (result) => {
      const parts = [`${result.imported ?? 0} added`, `${result.updated ?? 0} updated`]
      if (result.removed) {
        parts.push(`${result.removed} removed`)
      }
      toast.success(`Stock loaded: ${parts.join(', ')}. ${result.totalTitles ?? 0} titles, ${result.totalCopies ?? 0} copies.`)
      setIsReloadOpen(false)
      setReloadFile(null)
      setReplaceAll(false)
      setSelectedBookId(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['restock'] }),
      ])
      if (fetchCoversAfter) {
        setBulkCovers('auto')
      }
    },
  })

  const closeReload = () => {
    setIsReloadOpen(false)
    setReloadFile(null)
    setReplaceAll(false)
    importCatalogMutation.reset()
  }

  const selectedId = selectedBook ? String(selectedBook.bookId ?? selectedBook.id ?? '') : ''

  const onSelectBook = (bookId: string) => {
    setSelectedBookId(bookId)

    const matchedBook = (catalogQuery.data ?? []).find((book) => {
      const id = String(book.bookId ?? book.id ?? '')
      return id === bookId
    })

    setStockDraft(typeof matchedBook?.stock === 'number' ? matchedBook.stock : 0)
    setUpdateThumbnail(null)
  }

  return (
    <>
      <section className="stats-grid">
        <article>
          <h2>Server</h2>
          <p>
            {healthQuery.isLoading && 'Checking...'}
            {healthQuery.isError && 'Offline'}
            {healthQuery.isSuccess && 'Online'}
          </p>
        </article>
        <article>
          <h2>Catalog Size</h2>
          <p>{catalogQuery.data?.length ?? 0} books</p>
        </article>
        <article>
          <h2>Orders</h2>
          <p>{(reservationsQuery.data ?? []).filter((order) => order.status === 'ACTIVE').length} open</p>
        </article>
        <article>
          <h2>Restock Requests</h2>
          <p>{restockQuery.data?.length ?? 0} queued</p>
        </article>
      </section>

      <div className="catalog-layout">
        {catalogQuery.isError && <div className="error-banner">Catalog load failed: {catalogQuery.error.message}</div>}

        <BookTable books={catalogQuery.data ?? []} selectedBookId={selectedBookId} onSelectBook={onSelectBook} />

        <section className="panel">
        <div className="catalog-detail-header">
          <div>
            <h2>Book Details</h2>
            <p className="panel-note">Click any listing to inspect details and update stock.</p>
          </div>
          <div className="catalog-actions">
            {canAdmin && (
              <button type="button" className="ghost" onClick={() => setIsReloadOpen(true)}>
                Reload stock from Excel
              </button>
            )}

            <button type="button" className="ghost" onClick={() => setBulkCovers('open')}>
              Fetch all covers
            </button>

            <button type="button" onClick={() => setIsCreateOpen(true)}>
              Create Book
            </button>
          </div>
        </div>

        {!selectedBook && <p>No book selected yet.</p>}

        {selectedBook && (
          <>
            <BookThumbnail
              title={String(selectedBook.title ?? 'Untitled Book')}
              thumbnailUrl={selectedBook.thumbnailUrl}
              imageClassName="selected-book-thumb"
              fallbackClassName="fallback-thumb-selected"
              maxTitleLength={68}
            />

            <dl className="detail-list">
              <div>
                <dt>Title</dt>
                <dd>{String(selectedBook.title ?? 'Untitled')}</dd>
              </div>
              <div>
                <dt>Author</dt>
                <dd>{String(selectedBook.author ?? 'Unknown')}</dd>
              </div>
              <div>
                <dt>Book ID</dt>
                <dd className="detail-id-value">{selectedId}</dd>
              </div>
              <div>
                <dt>Price</dt>
                <dd>{formatCurrency(selectedBook.price)}</dd>
              </div>
              <div>
                <dt>Stock</dt>
                <dd>{typeof selectedBook.stock === 'number' ? selectedBook.stock : '-'}</dd>
              </div>
            </dl>

            <form
              onSubmit={(event) => {
                event.preventDefault()
                if (!selectedId) {
                  return
                }

                updateStockMutation.mutate({ bookId: selectedId, stock: stockDraft })
              }}
            >
              <label className="field">
                <span>Update Stock</span>
                <input
                  type="number"
                  min={0}
                  value={stockDraft}
                  onChange={(event) => setStockDraft(Number(event.target.value))}
                />
                <small>&nbsp;</small>
              </label>

              <button type="submit" disabled={updateStockMutation.isPending}>
                {updateStockMutation.isPending ? 'Updating...' : 'Update'}
              </button>

              {updateStockMutation.isSuccess && <div className="success-banner">Stock updated successfully.</div>}
              {updateStockMutation.isError && <div className="error-banner">{updateStockMutation.error.message}</div>}
            </form>

            <StoreCoverPanel
              key={selectedId}
              autoSearch={autoSearchBookId === selectedId}
              bookId={selectedId}
              bookTitle={String(selectedBook.title ?? '')}
              storeUrl={typeof selectedBook.storeUrl === 'string' ? selectedBook.storeUrl : null}
            />

            <form
              className="catalog-thumbnail-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (!selectedId || !updateThumbnail) {
                  return
                }

                updateThumbnailMutation.mutate({ bookId: selectedId, thumbnail: updateThumbnail })
              }}
            >
              <label className="field">
                <span>Or upload your own image</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => setUpdateThumbnail(event.target.files?.[0] ?? null)}
                />
                <small>{updateThumbnail ? updateThumbnail.name : '\u00a0'}</small>
              </label>

              <button type="submit" disabled={updateThumbnailMutation.isPending || !updateThumbnail}>
                {updateThumbnailMutation.isPending ? 'Uploading...' : 'Upload Thumbnail'}
              </button>

              {updateThumbnailMutation.isError && <div className="error-banner">{updateThumbnailMutation.error.message}</div>}
            </form>
          </>
        )}
        </section>

        {bulkCovers !== 'closed' && (
          <BulkCoverDialog
            books={catalogQuery.data ?? []}
            autoStart={bulkCovers === 'auto'}
            onChooseBook={(bookId) => {
              setBulkCovers('closed')
              setAutoSearchBookId(bookId)
              onSelectBook(bookId)
            }}
            onClose={() => setBulkCovers('closed')}
          />
        )}

        {isReloadOpen && (
          <div className="modal-backdrop" role="presentation" onClick={closeReload}>
            <section
              className="panel modal-panel"
              role="dialog"
              aria-modal="true"
              aria-label="Reload stock from Excel"
              onClick={(event) => event.stopPropagation()}
            >
              <h2>Reload stock from Excel</h2>
              <p className="panel-note">
                Uses the first sheet. Columns: <strong>title</strong>, <strong>author</strong>, category,{' '}
                <strong>stock</strong> (or quantity) and <strong>price</strong>. A blank price keeps the price the book
                already has. The whole file is checked first, so a bad row loads nothing.
              </p>

              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  if (reloadFile) {
                    importCatalogMutation.mutate({ file: reloadFile, replace: replaceAll })
                  }
                }}
              >
                <label className="field">
                  <span>Excel file (.xlsx)</span>
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={(event) => {
                      setReloadFile(event.target.files?.[0] ?? null)
                      importCatalogMutation.reset()
                    }}
                  />
                </label>

                <label className="check-row">
                  <input type="checkbox" checked={replaceAll} onChange={(event) => setReplaceAll(event.target.checked)} />
                  <span>
                    Replace all books
                    <small>
                      Removes every title that is not in this file. Use for a new service, after clearing the previous
                      report.
                    </small>
                  </span>
                </label>

                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={fetchCoversAfter}
                    onChange={(event) => setFetchCoversAfter(event.target.checked)}
                  />
                  <span>
                    Then fetch cover images
                    <small>Loads covers from the online store for books whose title matches exactly.</small>
                  </span>
                </label>

                {!replaceAll && (
                  <p className="panel-note">
                    Titles in the file are added or updated (stock is set to the file's number). Other titles are left
                    alone.
                  </p>
                )}
                {importCatalogMutation.isError && <div className="error-banner">{importCatalogMutation.error.message}</div>}

                <div className="reservation-actions">
                  <button type="submit" disabled={!reloadFile || importCatalogMutation.isPending}>
                    {importCatalogMutation.isPending ? 'Loading...' : replaceAll ? 'Replace all books' : 'Load stock'}
                  </button>
                  <button type="button" className="ghost" onClick={closeReload}>
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {isCreateOpen && (
          <div className="modal-backdrop" role="presentation" onClick={() => setIsCreateOpen(false)}>
            <section
              className="panel modal-panel"
              role="dialog"
              aria-modal="true"
              aria-label="Create book"
              onClick={(event) => event.stopPropagation()}
            >
            <div className="catalog-detail-header">
              <div>
                <h2>Add New Book</h2>
                <p className="panel-note">Add a single title. Use the Excel upload for a full list.</p>
              </div>
              <button type="button" className="ghost" onClick={() => setIsCreateOpen(false)}>
                Close
              </button>
            </div>

            <form
              onSubmit={form.handleSubmit((values) =>
                createBookMutation.mutate({
                  ...values,
                  thumbnail: createThumbnail,
                }),
              )}
            >
              {bookFieldMeta.map((field) => (
                <label key={field.name} className="field">
                  <span>{field.label}</span>
                  <input
                    type={field.type}
                    step={field.type === 'number' ? '0.01' : undefined}
                    {...form.register(field.name, field.type === 'number' ? { valueAsNumber: true } : undefined)}
                  />
                  <small>{form.formState.errors[field.name]?.message ?? '\u00a0'}</small>
                </label>
              ))}

              <label className="field">
                <span>Thumbnail (optional)</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => setCreateThumbnail(event.target.files?.[0] ?? null)}
                />
                <small>{createThumbnail ? createThumbnail.name : '\u00a0'}</small>
              </label>

              <button type="submit" disabled={createBookMutation.isPending}>
                {createBookMutation.isPending ? 'Saving...' : 'Create Book'}
              </button>
              {createBookMutation.isError && <div className="error-banner">{createBookMutation.error.message}</div>}
            </form>
            </section>
          </div>
        )}
      </div>
    </>
  )
}
