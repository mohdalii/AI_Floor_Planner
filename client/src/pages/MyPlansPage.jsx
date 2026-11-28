import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, PageSpinner } from '../components/Feedback'
import { errorMessage } from '../services/api'
import { deletePlan, listPlans } from '../services/plans'
import { formatArea, formatDate, formatLakh, formatMetres } from '../utils/format'

export default function MyPlansPage() {
  const [plans, setPlans] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    listPlans()
      .then((items) => active && setPlans(items))
      .catch((err) => active && setError(errorMessage(err, 'Your plans could not be loaded.')))
    return () => {
      active = false
    }
  }, [])

  async function remove(plan) {
    if (!window.confirm(`Delete “${plan.name}”? This cannot be undone.`)) {
      return
    }
    try {
      await deletePlan(plan.id)
      setPlans((current) => current.filter((p) => p.id !== plan.id))
    } catch (err) {
      setError(errorMessage(err, 'The plan could not be deleted.'))
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">My plans</h1>
          <p className="text-sm text-stone-500">Plans you have saved from the planner.</p>
        </div>
        <Link to="/planner" className="btn-primary">
          New plan
        </Link>
      </div>

      <div className="mt-6 space-y-4">
        {error && <Alert onClose={() => setError('')}>{error}</Alert>}
        {!plans && !error && <PageSpinner label="Loading your plans…" />}
        {plans && plans.length === 0 && (
          <div className="card p-10 text-center">
            <p className="font-medium text-stone-800">No saved plans yet</p>
            <p className="mt-1 text-sm text-stone-500">Generate a plan and press Save to keep it here.</p>
            <Link to="/planner" className="btn-primary mt-4">
              Open the planner
            </Link>
          </div>
        )}
        {plans && plans.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => {
              const s = plan.summary || {}
              const allPassed = s.checksPassed === s.checksTotal
              return (
                <li key={plan.id} className="card flex flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link to={`/plans/${plan.id}`} className="block truncate font-semibold text-stone-900 hover:text-teal-700">
                        {plan.name}
                      </Link>
                      <p className="text-xs text-stone-500">Saved {formatDate(plan.updatedAt)}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800">{s.title}</span>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <dt className="text-stone-500">Size</dt>
                    <dd className="text-stone-800">{s.width ? `${formatMetres(s.width)} × ${formatMetres(s.depth)}` : '—'}</dd>
                    <dt className="text-stone-500">Built-up</dt>
                    <dd className="text-stone-800">{s.builtUpArea ? formatArea(s.builtUpArea) : '—'}</dd>
                    <dt className="text-stone-500">Estimate</dt>
                    <dd className="text-stone-800">{s.estimatedCost ? formatLakh(s.estimatedCost) : '—'}</dd>
                    <dt className="text-stone-500">Checks</dt>
                    <dd className={allPassed ? 'text-emerald-700' : 'text-amber-700'}>
                      {s.checksPassed}/{s.checksTotal} passed
                    </dd>
                  </dl>
                  <div className="mt-5 flex gap-2">
                    <Link to={`/plans/${plan.id}`} className="btn-secondary flex-1">
                      Open
                    </Link>
                    <button type="button" className="btn-danger" onClick={() => remove(plan)}>
                      Delete
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
