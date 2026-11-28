import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import useAuth from '../../hooks/useAuth'
import PrintToggle from './PrintToggle'
import './shell.css'

function Mark() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <path d="M5 5h22v22H5z" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M5 17h8M19 5v12h8M13 17v10" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M13 23a4 4 0 0 1 4-4" fill="none" stroke="var(--blue)" strokeWidth="1.2" />
    </svg>
  )
}

const NAV = [
  ['/planner', '01', 'Planner'],
  ['/plans', '02', 'My drawings'],
]

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const signOut = () => {
    logout()
    navigate('/')
  }

  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="shell-head no-print">
        <div className="shell-head__row">
          <Link to="/" className="brand" aria-label="AI Floor Planner, home">
            <Mark />
            <span className="brand__name">AI Floor Planner</span>
            <span className="brand__set">
              Residential
              <br />
              drawing set
            </span>
          </Link>
          <nav className="shell-nav" aria-label="Main">
            {NAV.map(([to, n, label]) => (
              <NavLink key={to} to={to} className="shell-nav__item">
                <span className="shell-nav__n">{n}</span>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="shell-head__end">
            <PrintToggle />
            {user ? (
              <div className="account">
                <span className="account__name" title={user.email}>
                  {user.name}
                </span>
                <button type="button" onClick={signOut} className="btn btn--sm">
                  Sign out
                </button>
              </div>
            ) : (
              <div className="account">
                <NavLink to="/login" className="account__link">
                  Sign in
                </NavLink>
                <Link to="/register" className="btn btn--ink btn--sm account__join">
                  Create account
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="main" className="shell-main">
        <Outlet />
      </main>

      <footer className="shell-foot no-print">
        <div className="wrap shell-foot__grid">
          <div className="general-notes">
            <h2 className="eyebrow">General notes</h2>
            <ol>
              <li>Plans are concept layouts for discussion. Have them checked by an architect or structural engineer before construction.</li>
              <li>Room sizes are checked against the NBC 2016 minimums on clear, wall-face to wall-face dimensions.</li>
              <li>The layout model was trained on the ResPlan dataset (CC BY-NC-SA 4.0); it and its output are for non-commercial use.</li>
              <li>Cost rates are indicative 2026 averages. Replace them with local quotes before budgeting.</li>
            </ol>
          </div>
          <div className="foot-block">
            <span className="eyebrow">Drawing set</span>
            <strong>AI Floor Planner</strong>
            <span className="mono small muted">Transformer · solver · planner</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
