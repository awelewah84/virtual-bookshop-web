import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useToast } from '../hooks/useToast'
import { fetchStoreCover } from '../lib/api'
import type { StoreCoverMatch } from '../types/api'

const STORE_NAME = 'abundantlifehouse.org'

type Props = {
  bookId: string
  bookTitle: string
  storeUrl?: string | null
  /** Search the store for this title as soon as the panel opens (used when arriving from the bulk list). */
  autoSearch?: boolean
}

/** Finds a book's cover on the main online store: by its title, by other words, or from a pasted product link. */
export function StoreCoverPanel({ bookId, bookTitle, storeUrl, autoSearch = false }: Props) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [link, setLink] = useState(storeUrl ?? '')
  const [words, setWords] = useState('')
  const [choices, setChoices] = useState<{ query: string; matches: StoreCoverMatch[] } | null>(null)
  const [pendingKey, setPendingKey] = useState('')

  const mutation = useMutation({
    mutationFn: (payload: { storeUrl?: string; query?: string; key: string }) => {
      setPendingKey(payload.key)
      return fetchStoreCover(bookId, { storeUrl: payload.storeUrl, query: payload.query })
    },
    onSuccess: async (result) => {
      if (result.applied) {
        setChoices(null)
        setWords('')
        setLink(result.storeUrl ?? '')
        toast.success(`Cover loaded from the store: ${result.match?.title ?? bookTitle}`)
        await queryClient.invalidateQueries({ queryKey: ['catalog'] })
        return
      }

      setChoices({ query: result.query, matches: result.matches })
    },
    onSettled: () => setPendingKey(''),
  })

  const busy = mutation.isPending
  const sectionRef = useRef<HTMLElement | null>(null)
  const autoRan = useRef(false)

  useEffect(() => {
    if (autoSearch && !autoRan.current) {
      autoRan.current = true
      mutation.mutate({ query: bookTitle.replace(/^\s*\d{1,3}\s*[.)]\s+/, ''), key: 'title' })
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    // Runs once when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submitLink = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (link.trim()) {
      mutation.mutate({ storeUrl: link.trim(), key: 'link' })
    }
  }

  const submitWords = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (words.trim().length >= 2) {
      mutation.mutate({ query: words.trim(), key: 'words' })
    }
  }

  return (
    <section className="store-cover" aria-label="Cover image from the online store" ref={sectionRef}>
      <h3>Cover from the online store</h3>

      <div className="store-cover-actions">
        <button type="button" className="fetch-one-cover" onClick={() => mutation.mutate({ key: 'title' })} disabled={busy}>
          {busy && pendingKey === 'title' ? 'Searching...' : 'Fetch cover image'}
        </button>
        {storeUrl && (
          <a href={storeUrl} target="_blank" rel="noreferrer">
            View on store
          </a>
        )}
      </div>
      <p className="panel-note">
        Looks for this title on {STORE_NAME}. An exact match loads straight away; otherwise you choose.
      </p>

      <form onSubmit={submitLink}>
        <label className="field">
          <span>Store link</span>
          <input
            type="url"
            inputMode="url"
            placeholder={`https://${STORE_NAME}/product/...`}
            value={link}
            disabled={busy}
            onChange={(event) => setLink(event.target.value)}
          />
        </label>
        <button type="submit" className="ghost" disabled={busy || !link.trim()}>
          {busy && pendingKey === 'link' ? 'Fetching...' : 'Fetch from link'}
        </button>
      </form>

      {mutation.isError && <div className="error-banner">{mutation.error.message}</div>}

      {choices && (
        <div className="store-cover-choices">
          <p className="store-cover-choices-title">
            {choices.matches.length > 0
              ? `No exact match for "${choices.query}". Choose the right cover:`
              : `Nothing on the store matched "${choices.query}". Try other words, or paste the product link above.`}
          </p>

          {choices.matches.length > 0 && (
            <ul className="store-cover-grid">
              {choices.matches.map((match) => (
                <li key={match.storeUrl}>
                  <img src={match.previewUrl} alt="" loading="lazy" />
                  <span className="store-cover-name">
                    {match.title}
                    {match.kind === 'audio' && <small>Audio message</small>}
                  </span>
                  <button
                    type="button"
                    className="ghost"
                    disabled={busy}
                    onClick={() => mutation.mutate({ storeUrl: match.storeUrl, key: match.storeUrl })}
                  >
                    {busy && pendingKey === match.storeUrl ? 'Loading...' : 'Use this cover'}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={submitWords}>
            <label className="field">
              <span>Search the store with other words</span>
              <input
                type="search"
                placeholder="e.g. a shorter part of the title"
                value={words}
                onChange={(event) => setWords(event.target.value)}
              />
            </label>
            <div className="reservation-actions">
              <button type="submit" className="ghost" disabled={busy || words.trim().length < 2}>
                {busy && pendingKey === 'words' ? 'Searching...' : 'Search'}
              </button>
              <button type="button" className="ghost" onClick={() => setChoices(null)}>
                Close
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
