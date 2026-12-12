import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useToast } from '../hooks/useToast'
import { updateBook } from '../lib/api'
import { fromPence, parseMoneyToPence, toPence } from '../lib/money'
import type { Book } from '../types/api'

type Props = {
  bookId: string
  book: Book
}

type Draft = { title: string; author: string; category: string; price: string; stock: string }

function draftOf(book: Book): Draft {
  return {
    title: String(book.title ?? ''),
    author: String(book.author ?? ''),
    category: typeof book.category === 'string' ? book.category : '',
    price: (toPence(book.price) / 100).toFixed(2),
    stock: typeof book.stock === 'number' ? String(book.stock) : '0',
  }
}

/** Title, author, category, price and stock of one book, all editable and saved together. */
export function BookEditForm({ bookId, book }: Props) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft>(() => draftOf(book))
  const [problem, setProblem] = useState('')
  const saved = draftOf(book)
  const changed = (Object.keys(draft) as Array<keyof Draft>).some((key) => draft[key].trim() !== saved[key].trim())

  const mutation = useMutation({
    mutationFn: (payload: { title: string; author: string; category: string; price: number; stock: number }) =>
      updateBook(bookId, payload),
    onSuccess: async () => {
      toast.success('Book details saved.')
      await queryClient.invalidateQueries({ queryKey: ['catalog'] })
    },
  })

  const set = (key: keyof Draft) => (event: { target: { value: string } }) => {
    setProblem('')
    setDraft((current) => ({ ...current, [key]: event.target.value }))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const title = draft.title.trim()
    const author = draft.author.trim()
    const pence = parseMoneyToPence(draft.price)
    const stock = Number(draft.stock)

    if (!title || !author) {
      setProblem('Title and author are required.')
      return
    }
    if (pence === null || pence < 0) {
      setProblem('Price must be an amount such as 5.00.')
      return
    }
    if (!Number.isInteger(stock) || stock < 0) {
      setProblem('Stock must be a whole number, 0 or more.')
      return
    }

    mutation.mutate({ title, author, category: draft.category.trim(), price: fromPence(pence), stock })
  }

  return (
    <form className="book-edit-form" onSubmit={submit}>
      <label className="field book-edit-wide">
        <span>Title</span>
        <input value={draft.title} onChange={set('title')} required />
      </label>

      <label className="field book-edit-wide">
        <span>Author</span>
        <input value={draft.author} onChange={set('author')} required />
      </label>

      <label className="field book-edit-wide">
        <span>Category (optional)</span>
        <input value={draft.category} onChange={set('category')} />
      </label>

      <label className="field">
        <span>Price (£)</span>
        <input inputMode="decimal" value={draft.price} onChange={set('price')} required />
      </label>

      <label className="field">
        <span>Stock</span>
        <input type="number" min={0} step={1} inputMode="numeric" value={draft.stock} onChange={set('stock')} required />
      </label>

      <p className="book-edit-id">
        Book ID <code>{bookId}</code>
      </p>

      {(problem || mutation.isError) && (
        <div className="error-banner book-edit-wide">{problem || mutation.error?.message}</div>
      )}

      <div className="reservation-actions book-edit-wide">
        <button type="submit" disabled={!changed || mutation.isPending}>
          {mutation.isPending ? 'Saving...' : 'Save changes'}
        </button>
        {changed && (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setProblem('')
              mutation.reset()
              setDraft(saved)
            }}
          >
            Undo
          </button>
        )}
      </div>
    </form>
  )
}
