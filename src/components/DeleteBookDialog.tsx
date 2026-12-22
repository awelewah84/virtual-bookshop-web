import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useToast } from '../hooks/useToast'
import { deleteBook } from '../lib/api'

interface Props {
  book: { id: string; title: string; author: string; stock: number }
  onClose: () => void
  onDeleted?: () => void
}

/** Admin and Super only: removes a duplicate or mislabelled book. The API refuses while any order has it. */
export function DeleteBookDialog({ book, onClose, onDeleted }: Props) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [confirmed, setConfirmed] = useState(false)

  const mutation = useMutation({
    mutationFn: () => deleteBook(book.id),
    onSuccess: async () => {
      toast.success(`Deleted ${book.title}.`)
      onDeleted?.()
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
        aria-label="Delete book"
        onClick={(event) => event.stopPropagation()}
      >
        <h2>Delete book</h2>
        <p className="panel-note">
          For a book added by mistake, such as a duplicate or a wrong label. It is removed from the catalogue, stock and the
          members' list. A book still on any order cannot be deleted: delete or edit those orders first.
        </p>

        <div className="delete-book-summary">
          <strong>{book.title}</strong>
          {book.author && <small>{book.author}</small>}
          <small>{book.stock} in stock</small>
        </div>

        {book.stock > 0 && (
          <p className="money-callout balance-due">
            <strong>{book.stock}</strong> {book.stock === 1 ? 'copy is' : 'copies are'} still in stock for this book
            <small>They go with it. If they belong to the correct entry, add them there first.</small>
          </p>
        )}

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
            <span>I understand this book will be deleted.</span>
          </label>

          {mutation.isError && <div className="error-banner">{mutation.error.message}</div>}

          <div className="reservation-actions">
            <button type="submit" className="danger-solid" disabled={!confirmed || mutation.isPending}>
              {mutation.isPending ? 'Deleting...' : 'Delete book'}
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
