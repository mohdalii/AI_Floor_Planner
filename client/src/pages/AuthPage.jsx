import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Note } from '../components/Feedback'
import { ArrowRight } from '../components/icons'
import useAuth from '../hooks/useAuth'
import { errorMessage } from '../services/api'
import './pages.css'

// a door drawn in plan, swinging open
function DoorArt() {
  return (
    <svg viewBox="0 0 260 210" className="door-art" aria-hidden="true">
      <rect className="door-art__wall" x="10" y="150" width="62" height="14" />
      <rect className="door-art__wall" x="178" y="150" width="72" height="14" />
      <path className="door-art__swing" pathLength="1" d="M 178 150 A 106 106 0 0 0 72 44" />
      <line className="door-art__leaf" x1="72" y1="150" x2="178" y2="150" />
      <line className="door-art__axis" x1="125" y1="176" x2="125" y2="196" />
      <path className="door-art__arrow" d="M 119 182 L 125 170 L 131 182 Z" />
      <text className="door-art__text" x="125" y="207" textAnchor="middle">ENTRY</text>
    </svg>
  )
}

export default function AuthPage({ mode }) {
  const registering = mode === 'register'
  const { login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [fields, setFields] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (key) => (event) => setFields({ ...fields, [key]: event.target.value })

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (registering) {
        await register(fields.name, fields.email, fields.password)
      } else {
        await login(fields.email, fields.password)
      }
      navigate(location.state?.from || '/planner', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="wrap auth">
      <div className="sheet auth__sheet">
        <div className="auth__intro">
          <DoorArt />
          <span className="eyebrow">{registering ? 'New account' : 'Sign in'}</span>
          <h1 className="display auth__title">{registering ? 'Open a register' : 'Come in'}</h1>
          <p className="muted">
            {registering
              ? 'An account keeps a register of your drawings: save plans, rename them and reopen them later.'
              : 'Sign in to see the drawings in your register. You can draw plans without an account.'}
          </p>
        </div>

        <form className="auth__form" onSubmit={submit}>
          <div className="cells">
            {registering && (
              <label className="cell">
                <span className="tb-label">Name</span>
                <input className="cell__input" autoComplete="name" required value={fields.name} onChange={set('name')} />
              </label>
            )}
            <label className="cell">
              <span className="tb-label">Email</span>
              <input className="cell__input" type="email" autoComplete="email" required value={fields.email} onChange={set('email')} />
            </label>
            <label className="cell">
              <span className="tb-label">Password{registering ? ' · at least 6 characters' : ''}</span>
              <input
                className="cell__input"
                type="password"
                autoComplete={registering ? 'new-password' : 'current-password'}
                minLength={registering ? 6 : undefined}
                required
                value={fields.password}
                onChange={set('password')}
              />
            </label>
          </div>

          {error && <Note>{error}</Note>}

          <button type="submit" className="btn btn--ink btn--lg btn--block" disabled={busy}>
            {busy ? 'One moment…' : registering ? 'Create account' : 'Sign in'}
            {!busy && <ArrowRight />}
          </button>

          <p className="auth__switch">
            {registering ? 'Already have an account? ' : 'New here? '}
            <Link to={registering ? '/login' : '/register'} state={location.state}>
              {registering ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
