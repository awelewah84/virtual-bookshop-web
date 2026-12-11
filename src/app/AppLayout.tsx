import type { ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

type NavItem = { to: string; label: string; shortLabel: string; icon: ReactNode }

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const staffNavItems: NavItem[] = [
  {
    to: '/admin/sell',
    label: 'Quick Sale',
    shortLabel: 'Sell',
    icon: (
      <Icon>
        <path d="M4 5h2l2.2 10.2a1 1 0 0 0 1 .8h7.9a1 1 0 0 0 1-.8L19.5 8H7" />
        <circle cx="10" cy="19.5" r="1.2" />
        <circle cx="17" cy="19.5" r="1.2" />
      </Icon>
    ),
  },
  {
    to: '/admin/reservations',
    label: 'Orders & Balances',
    shortLabel: 'Orders',
    icon: (
      <Icon>
        <rect x="5" y="4" width="14" height="17" rx="2" />
        <path d="M9 9h6M9 13h6M9 17h3" />
      </Icon>
    ),
  },
  {
    to: '/admin/catalog',
    label: 'Books',
    shortLabel: 'Books',
    icon: (
      <Icon>
        <path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z" />
        <path d="M5 17a3 3 0 0 1 3-3h9" />
      </Icon>
    ),
  },
  {
    to: '/admin/stock',
    label: 'Stock',
    shortLabel: 'Stock',
    icon: (
      <Icon>
        <path d="M4 8l8-4 8 4-8 4z" />
        <path d="M4 8v8l8 4 8-4V8M12 12v8" />
      </Icon>
    ),
  },
  {
    to: '/admin/reconciliation',
    label: 'Reports',
    shortLabel: 'Reports',
    icon: (
      <Icon>
        <path d="M5 20V10M12 20V4M19 20v-7" />
      </Icon>
    ),
  },
]

export function AppLayout() {
  const { isAuthenticated, logout } = useAuth()

  return (
    <div className={`page-shell${isAuthenticated ? ' is-staff' : ''}`}>
      <header className="app-header">
        <div className="app-header-bar">
          <Link className="brand" to={isAuthenticated ? '/admin/sell' : '/'}>
            <span className="brand-mark" aria-hidden="true">
              DC
            </span>
            <span className="brand-text">
              <span className="eyebrow">DC UK · Apostolic Service</span>
              <span className="brand-title">Virtual Bookstore</span>
            </span>
          </Link>

          <div className="app-header-actions">
            {isAuthenticated ? (
              <>
                <NavLink className="header-link header-link-wide" to="/" end>
                  Public view
                </NavLink>
                <NavLink className="header-link" to="/admin/staff-users">
                  Staff
                </NavLink>
                <button type="button" className="ghost nav-auth-btn" onClick={logout}>
                  Logout
                </button>
              </>
            ) : (
              <NavLink className="button-link ghost-link nav-auth-btn" to="/login">
                Staff Login
              </NavLink>
            )}
          </div>
        </div>

        {isAuthenticated && (
          <nav className="main-nav" aria-label="Staff">
            {staffNavItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-pill${isActive ? ' active' : ''}`}
              >
                {item.icon}
                <span className="nav-label-full">{item.label}</span>
                <span className="nav-label-short">{item.shortLabel}</span>
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="route-content">
        <Outlet />
      </main>
    </div>
  )
}
