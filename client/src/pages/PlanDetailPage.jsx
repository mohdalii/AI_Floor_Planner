import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loader, Note, PageLoader } from '../components/Feedback'
import PlanEditor from '../components/editor/PlanEditor'
import { ArrowLeft, Cube, Pencil, Printer } from '../components/icons'
import PlanSheet from '../components/sheet/PlanSheet'
import useAuth from '../hooks/useAuth'
import { errorMessage } from '../services/api'
import { deletePlan, exportPlan, getPlan, renamePlan, updatePlan } from '../services/plans'
import { downloadBlob, downloadJSON, slug } from '../utils/format'
import { DEFAULT_REQUIREMENTS, SQFT_PER_M2 } from '../utils/requirements'
import { writeSession } from '../utils/session'
import './pages.css'

const ModelViewer = lazy(() => import('../components/model3d/ModelViewer'))

// saved requirements -> the planner's form
function toForm(requirements = {}) {
  const form = { ...DEFAULT_REQUIREMENTS }
  for (const key of ['bedrooms', 'bathrooms', 'halls', 'balconies', 'storages', 'separateDining', 'sitout', 'parking', 'quality']) {
    if (requirements[key] !== undefined && requirements[key] !== null) form[key] = requirements[key]
  }
  if (requirements.plotWidth && requirements.plotDepth) {
    Object.assign(form, { usePlot: true, plotWidth: requirements.plotWidth, plotDepth: requirements.plotDepth, plotUnit: requirements.plotUnit || 'm' })
    if (requirements.plinthArea) {
      // the brief gives the plinth in the plot's unit
      const plinth = form.plotUnit === 'ft' ? requirements.plinthArea * SQFT_PER_M2 : requirements.plinthArea
      form.plinth = String(Math.round(plinth * 10) / 10)
    }
  } else {
    form.usePlot = false
  }
  return form
}

export default function PlanDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [loaded, setLoaded] = useState(null) // { id, saved } or { id, error }
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const [drawing, setDrawing] = useState(false) // the plan editor is open
  const [saving, setSaving] = useState(false)
  const [model, setModel] = useState(false)
  const [downloading, setDownloading] = useState('')

  useEffect(() => {
    let active = true
    getPlan(id)
      .then((saved) => active && setLoaded({ id, saved }))
      .catch((err) => active && setLoaded({ id, error: errorMessage(err, 'This drawing could not be loaded.') }))
    return () => {
      active = false
    }
  }, [id])

  if (!loaded || loaded.id !== id) {
    return <PageLoader label="Fetching the drawing" />
  }
  if (loaded.error) {
    return (
      <div className="wrap detail">
        <Note>{loaded.error}</Note>
        <Link to="/plans" className="btn detail__back">
          <ArrowLeft />
          Back to the register
        </Link>
      </div>
    )
  }

  const { saved } = loaded
  const variant = saved.requirements?.variant ?? saved.plan.variant ?? null

  async function download(format) {
    setDownloading(format)
    setError('')
    try {
      if (format === 'json') {
        downloadJSON(saved.plan, `${slug(saved.name)}.json`)
      } else {
        downloadBlob(await exportPlan(saved.plan, format, saved.name.toUpperCase()), `${slug(saved.name)}.${format}`)
      }
    } catch (err) {
      setError(errorMessage(err, 'The drawing could not be created.'))
    } finally {
      setDownloading('')
    }
  }

  async function rename(event) {
    event.preventDefault()
    try {
      const updated = await renamePlan(saved.id, editing)
      setLoaded({ id, saved: { ...saved, name: updated.name, updatedAt: updated.updatedAt } })
      setEditing(null)
    } catch (err) {
      setError(errorMessage(err, 'The drawing could not be renamed.'))
    }
  }

  async function remove() {
    if (!window.confirm(`Delete “${saved.name}”? This cannot be undone.`)) {
      return
    }
    try {
      await deletePlan(saved.id)
      navigate('/plans', { replace: true })
    } catch (err) {
      setError(errorMessage(err, 'The drawing could not be deleted.'))
    }
  }

  // carry the brief and this plan over to the planner
  function reopen() {
    const form = toForm(saved.requirements)
    writeSession({ form, result: { plan: saved.plan, form, variant: variant ?? 0, at: saved.createdAt, edited: Boolean(saved.plan.edited) } })
    navigate('/planner')
  }

  async function saveEdits(plan, changes) {
    if (!changes) {
      setDrawing(false)
      return
    }
    setSaving(true)
    setError('')
    try {
      const updated = await updatePlan(saved.id, plan)
      setLoaded({ id, saved: { ...saved, plan, summary: updated.summary, updatedAt: updated.updatedAt } })
      setDrawing(false)
    } catch (err) {
      setError(errorMessage(err, 'The changes could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  const projectEditor =
    editing !== null ? (
      <form className="tb-save" onSubmit={rename}>
        <input className="field" aria-label="Drawing name" value={editing} maxLength={80} required autoFocus
          onChange={(event) => setEditing(event.target.value)} />
        <div className="tb-save__buttons">
          <button type="submit" className="btn btn--ink btn--sm">
            Rename
          </button>
          <button type="button" className="btn btn--sm" onClick={() => setEditing(null)}>
            Cancel
          </button>
        </div>
      </form>
    ) : (
      <div className="tb-edit">
        <strong className="tb-project">{saved.name}</strong>
        <button type="button" className="btn btn--quiet btn--sm" onClick={() => setEditing(saved.name)} aria-label="Rename this drawing"
          title="Rename">
          <Pencil />
        </button>
      </div>
    )

  const actions = (
    <>
      <button type="button" className="btn btn--ink" onClick={reopen} title="Open the brief and this plan in the planner">
        Reopen in the planner
      </button>
      <div className="tb-actions__row tb-actions__row--2">
        <button type="button" className="btn" onClick={() => setDrawing(true)} title="Move walls, add rooms, doors and windows">
          <Pencil />
          Edit
        </button>
        <button type="button" className="btn" onClick={() => setModel(true)} title="The house in 3D, furnished, on its plot">
          <Cube />
          3D model
        </button>
      </div>
      <div className="tb-actions__row">
        {['png', 'dxf', 'json'].map((format) => (
          <button key={format} type="button" className="btn btn--sm" onClick={() => download(format)} disabled={Boolean(downloading)}>
            {downloading === format ? '…' : format.toUpperCase()}
          </button>
        ))}
      </div>
      <button type="button" className="btn btn--quiet btn--sm" onClick={() => window.print()}>
        <Printer />
        Print the sheet
      </button>
      <button type="button" className="btn btn--red btn--sm" onClick={remove}>
        Delete drawing
      </button>
    </>
  )

  return (
    <div className="wrap detail">
      <nav className="crumbs mono no-print" aria-label="Breadcrumb">
        <Link to="/plans">
          <ArrowLeft />
          Drawing register
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{saved.name}</span>
      </nav>
      {error && (
        <div className="no-print">
          <Note onClose={() => setError('')}>{error}</Note>
        </div>
      )}
      {drawing ? (
        <PlanEditor plan={saved.plan} project={saved.name} rev={variant} client={user?.name} date={saved.createdAt}
          unit={saved.requirements?.plotUnit === 'm' ? 'm' : 'ft'} doneLabel="Save changes" saving={saving} onDone={saveEdits}
          onCancel={() => setDrawing(false)} />
      ) : (
        <PlanSheet plan={saved.plan} project={saved.name} projectEditor={projectEditor} rev={variant} client={user?.name}
          date={saved.createdAt} actions={actions} animate />
      )}
      {model && (
        <Suspense fallback={<div className="model-fallback"><Loader label="Loading the 3D model" /></div>}>
          <ModelViewer plan={saved.plan} title={saved.name} onClose={() => setModel(false)} />
        </Suspense>
      )}
    </div>
  )
}
