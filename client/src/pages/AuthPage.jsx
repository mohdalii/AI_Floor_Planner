import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Alert } from '../components/Feedback'
import useAuth from '../hooks/useAuth'
import { errorMessage } from '../services/api'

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
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card p-6 sm:p-8">
        <h1 className="text-2xl font-semibold text-stone-900">{registering ? 'Create an account' : 'Log in'}</h1>
        <p className="mt-1 text-sm text-stone-500">
          {registering ? 'Save the plans you generate and come back to them later.' : 'Welcome back.'}
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          {error && <Alert>{error}</Alert>}
          {registering && (
            <div>
              <label className="label" htmlFor="name">Name</label>
              <input id="name" className="field" autoComplete="name" required value={fields.name} onChange={set('name')} />
            </div>
          )}
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" className="field" autoComplete="email" required value={fields.email} onChange={set('email')} />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              className="field"
              autoComplete={registering ? 'new-password' : 'current-password'}
              minLength={registering ? 6 : undefined}
              required
              value={fields.password}
              onChange={set('password')}
            />
            {registering && <p className="mt-1 text-xs text-stone-500">At least 6 characters.</p>}
          </div>
          <button type="submit" className="btn-primary w-full py-2.5" disabled={busy}>
            {busy ? 'Please wait…' : registering ? 'Create account' : 'Log in'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-stone-600">
          {registering ? 'Already have an account? ' : 'New here? '}
          <Link to={registering ? '/login' : '/register'} state={location.state} className="font-medium text-teal-700 hover:underline">
            {registering ? 'Log in' : 'Create an account'}
          </Link>
        </p>
      </div>
    </div>
  )
}
