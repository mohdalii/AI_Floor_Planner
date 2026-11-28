import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import useAuth from '../hooks/useAuth'

function NavItem({ to, children }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `rounded-md px-2 py-1.5 text-sm whitespace-nowrap sm:px-3 ${isActive ? 'bg-stone-100 font-medium text-stone-900' : 'text-stone-600 hover:text-stone-900'}`
      }
    >
      {children}
    </NavLink>
  )
}

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-semibold text-stone-900">
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <rect x="2" y="2" width="28" height="28" rx="5" fill="#0f766e" />
        <path d="M7 7h18v18H7z" fill="none" stroke="#fff" strokeWidth="2.4" />
        <path d="M7 16h7M18 7v9h7M14 16v9" fill="none" stroke="#fff" strokeWidth="1.6" />
      </svg>
      <span className="hidden sm:inline">AI Floor Planner</span>
    </Link>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const signOut = () => {
    logout()
    navigate('/')
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4">
          <Logo />
          <nav className="flex items-center gap-1">
            <NavItem to="/planner">Planner</NavItem>
            {user && <NavItem to="/plans">My plans</NavItem>}
            {user ? (
              <div className="ml-1 flex items-center gap-2 border-l border-stone-200 pl-2 sm:ml-2 sm:pl-3">
                <span className="hidden text-sm text-stone-600 md:inline">{user.name}</span>
                <button type="button" onClick={signOut} className="btn-secondary px-3 py-1.5 whitespace-nowrap">
                  Log out
                </button>
              </div>
            ) : (
              <div className="ml-1 flex items-center gap-1 sm:ml-2 sm:gap-2">
                <NavItem to="/login">Log in</NavItem>
                <Link to="/register" className="btn-primary px-3 py-1.5 whitespace-nowrap">
                  Sign up
                </Link>
              </div>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-6 text-xs text-stone-500">
          Plans are concept layouts for discussion - have them checked by an architect or engineer before
          construction. The layout model was trained on the ResPlan dataset (CC BY-NC-SA 4.0).
        </div>
      </footer>
    </div>
  )
}
