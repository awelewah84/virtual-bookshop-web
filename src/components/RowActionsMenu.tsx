import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export type RowAction = {
  label: string
  onSelect: () => void
  disabled?: boolean
  /** Shown in red, for actions that lock someone out. */
  danger?: boolean
}

type Props = {
  /** Read out by screen readers, e.g. "Actions for j.smith". */
  label: string
  actions: RowAction[]
}

/** A "⋯" button that opens a short list of actions for one table row. */
export function RowActionsMenu({ label, actions }: Props) {
  const [open, setOpen] = useState(false)
  // Placed against the screen, not the table, so a scrolling table cannot clip it.
  const [position, setPosition] = useState<{ top?: number; bottom?: number; right: number }>({ right: 0 })
  const rootRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const menuId = useId()

  const place = useCallback(() => {
    if (!buttonRef.current) {
      return
    }
    // Open upwards when the row is near the bottom of the screen, so the menu is not cut off.
    const rect = buttonRef.current.getBoundingClientRect()
    const right = Math.max(8, window.innerWidth - rect.right)
    const openUp = window.innerHeight - rect.bottom < 48 * actions.length + 24
    setPosition(openUp ? { bottom: window.innerHeight - rect.top + 6, right } : { top: rect.bottom + 6, right })
  }, [actions.length])

  useEffect(() => {
    if (!open) {
      return
    }

    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }

    // Follow the button when the page scrolls or the screen changes size (phone address bars do this often).
    const follow = () => place()

    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', follow)
    window.addEventListener('scroll', follow, true)
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true })

    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', follow)
      window.removeEventListener('scroll', follow, true)
    }
  }, [open, place])

  const toggle = () => {
    if (!open) {
      place()
    }
    setOpen((value) => !value)
  }

  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return
    }
    event.preventDefault()
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1
    items[(next + items.length) % items.length]?.focus({ preventScroll: true })
  }

  return (
    <div className="row-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="ghost row-menu-trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
      >
        <span aria-hidden="true">⋯</span>
      </button>

      {open &&
        createPortal(
        // Rendered at page level: a panel's blur effect would otherwise trap a fixed menu inside the table.
        <div ref={menuRef} id={menuId} role="menu" aria-label={label} className="row-menu-list" style={position} onKeyDown={moveFocus}>
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              className={action.danger ? 'danger' : undefined}
              disabled={action.disabled}
              onClick={() => {
                setOpen(false)
                action.onSelect()
              }}
            >
              {action.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  )
}
