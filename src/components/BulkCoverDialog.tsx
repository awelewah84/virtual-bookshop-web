import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { fetchStoreCover } from '../lib/api'
import { useToast } from '../hooks/useToast'
import type { Book, StoreCoverMatch } from '../types/api'

type Props = {
  books: Book[]
  /** Start straight away (used right after a stock reload). */
  autoStart?: boolean
  onChooseBook: (bookId: string) => void
  onClose: () => void
}

type Outcome = { bookId: string; title: string; matches: StoreCoverMatch[] }

const bookIdOf = (book: Book) => String(book.bookId ?? book.id ?? '')
const hasCover = (book: Book) => Boolean(book.thumbnailUpdatedAt)

/**
 * Goes through the books that have no cover, one at a time, and loads the cover from the online store when the
 * title matches exactly. The rest are listed so the steward can choose a cover for each.
 */
export function BulkCoverDialog({ books, autoStart = false, onChooseBook, onClose }: Props) {
  const queryClient = useQueryClient()
  // The list to work through is fixed when the dialog opens, so refreshes do not change it under us.
  const [queue] = useState(() => books.filter((book) => bookIdOf(book) && !hasCover(book)))
  const [phase, setPhase] = useState<'ready' | 'running' | 'done'>('ready')
  const [done, setDone] = useState(0)
  const [loaded, setLoaded] = useState(0)
  const [needChoice, setNeedChoice] = useState<Outcome[]>([])
  const [failed, setFailed] = useState<Array<{ title: string; reason: string }>>([])
  const [current, setCurrent] = useState('')
  const [applying, setApplying] = useState('')
  const toast = useToast()
  const stopRef = useRef(false)

  // Picking a cover for a listed book, without leaving this window.
  const choose = async (item: Outcome, match: StoreCoverMatch) => {
    const key = `${item.bookId}|${match.storeUrl}`
    setApplying(key)

    try {
      const result = await fetchStoreCover(item.bookId, { storeUrl: match.storeUrl })
      if (!result.applied) {
        throw new Error('That cover could not be loaded')
      }
      setNeedChoice((list) => list.filter((entry) => entry.bookId !== item.bookId))
      setLoaded((count) => count + 1)
      void queryClient.invalidateQueries({ queryKey: ['catalog'] })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'That cover could not be loaded')
    } finally {
      setApplying('')
    }
  }
  const startedRef = useRef(false)

  const run = async () => {
    if (startedRef.current) {
      return
    }
    startedRef.current = true
    setPhase('running')

    for (const book of queue) {
      if (stopRef.current) {
        break
      }

      const title = String(book.title ?? '')
      setCurrent(title)

      try {
        const result = await fetchStoreCover(bookIdOf(book))
        if (result.applied) {
          setLoaded((count) => count + 1)
        } else {
          setNeedChoice((list) => [...list, { bookId: bookIdOf(book), title, matches: result.matches }])
        }
      } catch (error) {
        setFailed((list) => [...list, { title, reason: error instanceof Error ? error.message : 'Failed' }])
      }

      setDone((count) => count + 1)
    }

    setCurrent('')
    setPhase('done')
    await queryClient.invalidateQueries({ queryKey: ['catalog'] })
  }

  useEffect(() => {
    // Cleared here rather than in run(): React re-runs this effect in development, and the clean-up in between
    // must not leave the stop flag set.
    stopRef.current = false

    if (autoStart && queue.length > 0) {
      void run()
    }

    return () => {
      stopRef.current = true
    }
    // Runs once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const close = () => {
    stopRef.current = true
    void queryClient.invalidateQueries({ queryKey: ['catalog'] })
    onClose()
  }

  const total = queue.length
  const stoppedEarly = phase === 'done' && done < total

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="panel modal-panel" role="dialog" aria-modal="true" aria-label="Fetch cover images">
        <h2>{phase === 'running' ? 'Fetching cover images...' : 'Fetch cover images'}</h2>

        {total === 0 ? (
          <p className="empty-state">Every book already has a cover.</p>
        ) : (
          <>
            <p className="panel-note">
              {total} {total === 1 ? 'book has' : 'books have'} no cover. Each is looked up on the online store. A cover
              is loaded only when the title matches exactly; the rest are listed for you to choose.
            </p>

            {phase !== 'ready' && (
              <>
                <progress className="bulk-progress" max={total} value={done} aria-label="Progress" />
                <dl className="money-summary">
                  <div>
                    <dt>Checked</dt>
                    <dd>
                      {done} of {total}
                    </dd>
                  </div>
                  <div>
                    <dt>Loaded</dt>
                    <dd>{loaded}</dd>
                  </div>
                  <div>
                    <dt>To choose</dt>
                    <dd>{needChoice.length + failed.length}</dd>
                  </div>
                </dl>
              </>
            )}

            {phase === 'running' && (
              <p className="panel-note" aria-live="polite">
                Fetching: <strong>{current || '...'}</strong>
                <br />
                Keep this window open until it finishes.
              </p>
            )}

            {phase === 'done' && (
              <p className="success-banner" role="status">
                {stoppedEarly ? 'Stopped. ' : 'Finished. '}
                {loaded} {loaded === 1 ? 'cover' : 'covers'} loaded.
              </p>
            )}

            {phase === 'done' && needChoice.length + failed.length > 0 && (
              <>
                <p className="store-cover-choices-title">
                  No exact match for these {needChoice.length + failed.length}. Pick the right cover for each:
                </p>
                <ul className="bulk-cover-list">
                  {needChoice.map((item) => (
                    <li key={item.bookId} className="bulk-cover-item">
                      <strong>{item.title}</strong>

                      {item.matches.length > 0 && (
                        <ul className="store-cover-grid">
                          {item.matches.map((match) => {
                            const key = `${item.bookId}|${match.storeUrl}`
                            return (
                              <li key={match.storeUrl}>
                                <img src={match.previewUrl} alt="" loading="lazy" />
                                <span className="store-cover-name">
                                  {match.title}
                                  {match.kind === 'audio' && <small>Audio message</small>}
                                </span>
                                <button
                                  type="button"
                                  className="ghost"
                                  disabled={applying !== ''}
                                  onClick={() => void choose(item, match)}
                                >
                                  {applying === key ? 'Loading...' : 'Use this cover'}
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      )}

                      <button type="button" className="link-button" onClick={() => onChooseBook(item.bookId)}>
                        {item.matches.length === 0
                          ? 'Nothing similar found. Open this book to search or paste a store link'
                          : 'None of these? Open this book to search or paste a store link'}
                      </button>
                    </li>
                  ))}
                  {failed.map((item) => (
                    <li key={`failed-${item.title}`} className="bulk-cover-failed">
                      {item.title}
                      <small>{item.reason}</small>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {phase === 'done' && total > 0 && needChoice.length + failed.length === 0 && (
              <p className="panel-note">Every book in this run now has a cover.</p>
            )}
          </>
        )}

        <div className="reservation-actions">
          {phase === 'ready' && total > 0 && (
            <button type="button" onClick={() => void run()}>
              Start
            </button>
          )}
          {phase === 'running' ? (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                stopRef.current = true
              }}
            >
              Stop
            </button>
          ) : (
            <button type="button" className="ghost" onClick={close}>
              Close
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
