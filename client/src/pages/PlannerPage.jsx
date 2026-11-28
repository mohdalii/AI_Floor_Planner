import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Spinner } from '../components/Feedback'
import PlanResult from '../components/PlanResult'
import PlanViewer from '../components/PlanViewer'
import RequirementsForm from '../components/RequirementsForm'
import samplePlan from '../assets/sample-plan.json'
import useAuth from '../hooks/useAuth'
import { errorMessage } from '../services/api'
import { exportPlan, generatePlan, savePlan } from '../services/plans'
import { downloadBlob, slug } from '../utils/format'
import { DEFAULT_REQUIREMENTS, describeRequirements, toRequest } from '../utils/requirements'

// keep the last plan when the page reloads or the user goes off to log in
const STORAGE_KEY = 'floor-planner-session'

function restore() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || {}
  } catch {
    return {}
  }
}

export default function PlannerPage() {
  const { user } = useAuth()
  const [form, setForm] = useState(() => restore().form || DEFAULT_REQUIREMENTS)
  const [result, setResult] = useState(() => restore().result || null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [saveName, setSaveName] = useState(null)
  const [saving, setSaving] = useState(false)
  const [downloading, setDownloading] = useState('')

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ form, result }))
    } catch {
      // storage full or disabled - not worth bothering the user about
    }
  }, [form, result])

  async function run(requirements, variant) {
    setBusy(true)
    setError('')
    setNotice(null)
    setSaveName(null)
    try {
      const plan = await generatePlan(toRequest(requirements, variant))
      setResult({ plan, form: requirements, variant })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function download(format) {
    setDownloading(format)
    setError('')
    try {
      const title = `${result.plan.title} floor plan`
      const blob = await exportPlan(result.plan, format, title.toUpperCase())
      downloadBlob(blob, `${slug(describeRequirements(result.form))}-option-${result.variant + 1}.${format}`)
    } catch (err) {
      setError(errorMessage(err, 'The drawing could not be created.'))
    } finally {
      setDownloading('')
    }
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { form: f, variant, plan } = result
      const requirements = {
        bedrooms: f.bedrooms,
        bathrooms: f.bathrooms,
        balconies: f.balconies,
        storages: f.storages,
        quality: f.quality,
        variant,
        ...(f.usePlot ? { plotWidth: Number(f.plotWidth), plotDepth: Number(f.plotDepth), plotUnit: f.plotUnit } : {}),
      }
      const saved = await savePlan({ name: saveName, requirements, plan })
      setSaveName(null)
      setNotice({ id: saved.id, name: saved.name })
    } catch (err) {
      setError(errorMessage(err, 'The plan could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  const actions = result && (
    <>
      <button type="button" className="btn-secondary" onClick={() => run(result.form, result.variant + 1)} disabled={busy}>
        Try another layout
      </button>
      <button type="button" className="btn-secondary" onClick={() => download('png')} disabled={!!downloading}>
        {downloading === 'png' ? <Spinner className="h-4 w-4" /> : null} PNG
      </button>
      <button type="button" className="btn-secondary" onClick={() => download('dxf')} disabled={!!downloading}>
        {downloading === 'dxf' ? <Spinner className="h-4 w-4" /> : null} DXF (CAD)
      </button>
      {user ? (
        <button type="button" className="btn-primary" onClick={() => setSaveName(describeRequirements(result.form))}>
          Save
        </button>
      ) : (
        <Link to="/login" state={{ from: '/planner' }} className="btn-primary">
          Log in to save
        </Link>
      )}
    </>
  )

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <RequirementsForm value={form} onChange={setForm} onSubmit={() => run(form, 0)} busy={busy} />
        </aside>

        <div className="min-w-0 space-y-4">
          {error && <Alert onClose={() => setError('')}>{error}</Alert>}
          {notice && (
            <Alert kind="success" onClose={() => setNotice(null)}>
              Saved as “{notice.name}”.{' '}
              <Link to={`/plans/${notice.id}`} className="font-medium underline">
                Open it
              </Link>{' '}
              or see <Link to="/plans" className="font-medium underline">all your plans</Link>.
            </Alert>
          )}
          {saveName !== null && (
            <form onSubmit={save} className="card flex flex-wrap items-end gap-3 p-4">
              <div className="min-w-60 flex-1">
                <label className="label" htmlFor="plan-name">Plan name</label>
                <input id="plan-name" className="field" value={saveName} maxLength={80} required autoFocus
                  onChange={(event) => setSaveName(event.target.value)} />
              </div>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save plan'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setSaveName(null)}>
                Cancel
              </button>
            </form>
          )}

          <div className="relative">
            {result ? (
              <PlanResult
                key={`${result.variant}-${result.plan.metrics.score}`}
                plan={result.plan}
                heading={`${result.plan.title} floor plan - option ${result.variant + 1}`}
                actions={actions}
              />
            ) : (
              <div className="card p-6">
                <h2 className="text-lg font-semibold text-stone-900">Your plan will appear here</h2>
                <p className="mt-1 text-sm text-stone-600">
                  Choose the rooms on the left and press <span className="font-medium">Generate floor plan</span>. Each
                  plan takes a second or two; use “Try another layout” to see alternatives for the same rooms.
                </p>
                <div className="mt-6 opacity-40">
                  <PlanViewer plan={samplePlan} showLabels={false} showDimensions={false} className="mx-auto h-auto max-h-[55vh] w-full" />
                </div>
              </div>
            )}
            {busy && (
              <div className="absolute inset-0 flex items-start justify-center rounded-xl bg-white/70 pt-32 backdrop-blur-[1px]">
                <div className="card flex items-center gap-3 px-5 py-4 text-sm text-stone-700">
                  <Spinner />
                  Generating your floor plan…
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
