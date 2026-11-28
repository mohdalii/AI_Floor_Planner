import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Alert, PageSpinner, Spinner } from '../components/Feedback'
import PlanResult from '../components/PlanResult'
import { errorMessage } from '../services/api'
import { deletePlan, exportPlan, getPlan, renamePlan } from '../services/plans'
import { downloadBlob, formatDate, slug } from '../utils/format'

export default function PlanDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState(null) // { id, saved } or { id, error }
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const [downloading, setDownloading] = useState('')

  useEffect(() => {
    let active = true
    getPlan(id)
      .then((saved) => active && setLoaded({ id, saved }))
      .catch((err) => active && setLoaded({ id, error: errorMessage(err, 'This plan could not be loaded.') }))
    return () => {
      active = false
    }
  }, [id])

  if (!loaded || loaded.id !== id) {
    return <PageSpinner label="Loading plan…" />
  }
  if (loaded.error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <Alert>{loaded.error}</Alert>
        <Link to="/plans" className="btn-secondary mt-4">
          Back to my plans
        </Link>
      </div>
    )
  }

  const { saved } = loaded

  async function download(format) {
    setDownloading(format)
    try {
      const blob = await exportPlan(saved.plan, format, saved.name.toUpperCase())
      downloadBlob(blob, `${slug(saved.name)}.${format}`)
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
      setError(errorMessage(err, 'The plan could not be renamed.'))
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
      setError(errorMessage(err, 'The plan could not be deleted.'))
    }
  }

  const actions = (
    <>
      <button type="button" className="btn-secondary" onClick={() => download('png')} disabled={!!downloading}>
        {downloading === 'png' ? <Spinner className="h-4 w-4" /> : null} PNG
      </button>
      <button type="button" className="btn-secondary" onClick={() => download('dxf')} disabled={!!downloading}>
        {downloading === 'dxf' ? <Spinner className="h-4 w-4" /> : null} DXF (CAD)
      </button>
      <button type="button" className="btn-secondary" onClick={() => setEditing(saved.name)}>
        Rename
      </button>
      <button type="button" className="btn-danger" onClick={remove}>
        Delete
      </button>
    </>
  )

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link to="/plans" className="text-teal-700 hover:underline">
          ← My plans
        </Link>
        <span className="text-stone-500">Saved {formatDate(saved.createdAt)}</span>
      </div>
      {error && <Alert onClose={() => setError('')}>{error}</Alert>}
      {editing !== null && (
        <form onSubmit={rename} className="card flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-60 flex-1">
            <label className="label" htmlFor="rename">Plan name</label>
            <input id="rename" className="field" value={editing} maxLength={80} required autoFocus
              onChange={(event) => setEditing(event.target.value)} />
          </div>
          <button type="submit" className="btn-primary">Save name</button>
          <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
            Cancel
          </button>
        </form>
      )}
      <PlanResult plan={saved.plan} heading={saved.name} actions={actions} />
    </div>
  )
}
