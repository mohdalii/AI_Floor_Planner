import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PlanDrawing from '../components/drawing/PlanDrawing'
import { Note, PageLoader } from '../components/Feedback'
import { ArrowRight } from '../components/icons'
import { errorMessage } from '../services/api'
import { deletePlan, listPlans } from '../services/plans'
import { formatArea, formatLakh, formatSheetDate } from '../utils/format'
import './pages.css'

function SheetCard({ plan, number, onDelete }) {
  const s = plan.summary || {}
  const clean = s.checksPassed === s.checksTotal
  const facts = [s.title, s.builtUpArea ? formatArea(s.builtUpArea) : null, s.estimatedCost ? formatLakh(s.estimatedCost) : null]

  return (
    <article className="sheet card">
      <Link to={`/plans/${plan.id}`} className="card__thumb" tabIndex={-1} aria-hidden="true">
        {plan.preview ? <PlanDrawing plan={{ ...plan.preview, title: s.title }} mode="thumb" /> : <span className="card__empty mono">No preview</span>}
      </Link>
      <div className="card__block">
        <span className="card__no mono">{String(number).padStart(3, '0')}</span>
        <div className="card__title">
          <Link to={`/plans/${plan.id}`}>{plan.name}</Link>
          <span className="mono">{facts.filter(Boolean).join(' · ')}</span>
        </div>
      </div>
      <div className="card__foot">
        <span className="mono">{formatSheetDate(plan.updatedAt)}</span>
        <span className={`mono card__checks${clean ? '' : ' is-red'}`}>
          {s.checksPassed}/{s.checksTotal} checks
        </span>
        <button type="button" className="btn btn--quiet btn--sm card__delete" onClick={() => onDelete(plan)} aria-label={`Delete ${plan.name}`}>
          Delete
        </button>
      </div>
    </article>
  )
}

// The drawing register: every saved plan as a sheet, newest first.
export default function MyPlansPage() {
  const [plans, setPlans] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    listPlans()
      .then((items) => active && setPlans(items))
      .catch((err) => active && setError(errorMessage(err, 'Your drawings could not be loaded.')))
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

  // sheet numbers follow the order the plans were saved in
  const numbers = Object.fromEntries(
    [...(plans || [])].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).map((plan, i) => [plan.id, i + 1]),
  )

  return (
    <div className="wrap register">
      <header className="register__head">
        <div>
          <span className="eyebrow">Sheet 02</span>
          <h1 className="display register__title">Drawing register</h1>
        </div>
        {plans && (
          <p className="register__count mono">
            {plans.length} drawing{plans.length === 1 ? '' : 's'}
          </p>
        )}
        <Link to="/planner" className="btn btn--ink">
          New brief
          <ArrowRight />
        </Link>
      </header>

      {error && <Note onClose={() => setError('')}>{error}</Note>}
      {!plans && !error && <PageLoader label="Opening the register" />}

      {plans && plans.length === 0 && (
        <div className="sheet register__empty">
          <span className="eyebrow">Register empty</span>
          <h2 className="heading">No drawings saved yet</h2>
          <p className="muted">Draw a plan in the planner and press “Save to my drawings” to keep it here.</p>
          <Link to="/planner" className="btn btn--ink">
            Open the planner
            <ArrowRight />
          </Link>
        </div>
      )}

      {plans && plans.length > 0 && (
        <ul className="register__grid">
          {plans.map((plan) => (
            <li key={plan.id}>
              <SheetCard plan={plan} number={numbers[plan.id]} onDelete={remove} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
