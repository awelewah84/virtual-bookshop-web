import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { fetchStoreCover } from '../lib/api'
import type { Book } from '../types/api'

type Props = {
  books: Book[]
  /** Start straight away (used right after a stock reload). */
  autoStart?: boolean
  onChooseBook: (bookId: string) => void
  onClose: () => void
}

type Outcome = { bookId: string; title: string; choices: number }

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
  const stopRef = useRef(false)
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
          setNeedChoice((list) => [...list, { bookId: bookIdOf(book), title, choices: result.matches.length }])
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
                <p className="store-cover-choices-title">No exact match for these. Tap one to choose its cover:</p>
                <ul className="bulk-cover-list">
                  {needChoice.map((item) => (
                    <li key={item.bookId}>
                      <button type="button" className="ghost" onClick={() => onChooseBook(item.bookId)}>
                        {item.title}
                        <small>
                          {item.choices === 0
                            ? 'Nothing similar found'
                            : `${item.choices} possible ${item.choices === 1 ? 'cover' : 'covers'}`}
                        </small>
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
