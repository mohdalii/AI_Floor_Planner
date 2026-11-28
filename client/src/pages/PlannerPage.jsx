import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import BriefForm from '../components/brief/BriefForm'
import { Loader, Note } from '../components/Feedback'
import PlanEditor from '../components/editor/PlanEditor'
import { Cube, Pencil, Printer, Shuffle } from '../components/icons'
import Drafting from '../components/sheet/Drafting'
import EmptySheet from '../components/sheet/EmptySheet'
import PlanSheet from '../components/sheet/PlanSheet'
import useAuth from '../hooks/useAuth'
import { errorMessage } from '../services/api'
import { exportPlan, generatePlan, savePlan } from '../services/plans'
import { downloadBlob, downloadJSON, revLetter, slug } from '../utils/format'
import { DEFAULT_REQUIREMENTS, describeRequirements, savedRequirements, toRequest } from '../utils/requirements'
import { readSession, writeSession } from '../utils/session'
import './pages.css'

// three.js is loaded only when the 3D model is opened
const ModelViewer = lazy(() => import('../components/model3d/ModelViewer'))

const FORMATS = [
  ['png', 'PNG drawing with furniture'],
  ['dxf', 'DXF for AutoCAD'],
  ['json', 'Plan data as JSON'],
]

export default function PlannerPage() {
  const { user } = useAuth()
  // older sessions may lack newer fields, so fill them from the defaults
  const [form, setForm] = useState(() => ({ ...DEFAULT_REQUIREMENTS, ...readSession().form }))
  const [result, setResult] = useState(() => readSession().result || null)
  const [busy, setBusy] = useState(null) // { variant } while a plan is generated
  const [fresh, setFresh] = useState(false) // plot the next drawing in
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [saveName, setSaveName] = useState(null)
  const [saving, setSaving] = useState(false)
  const [downloading, setDownloading] = useState('')
  const [editing, setEditing] = useState(false)
  const [model, setModel] = useState(false) // the 3D model is open
  const briefRef = useRef(null)
  const boardRef = useRef(null)

  useEffect(() => {
    writeSession({ form, result })
  }, [form, result])

  async function run(requirements, variant) {
    if (result?.edited && !window.confirm('Drop the changes you made to this plan and draw a new one?')) {
      return
    }
    // bring the sheet into view so the drafting and the new plan are seen -
    // on a phone the sheet sits below the brief
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    boardRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    setBusy({ variant })
    setError('')
    setNotice(null)
    setSaveName(null)
    try {
      const plan = await generatePlan(toRequest(requirements, variant))
      setResult({ plan, form: requirements, variant, at: new Date().toISOString() })
      setFresh(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  // Ctrl+Enter (Cmd+Enter) submits the brief from anywhere on the page, with
  // the same validation as the button
  const onShortcut = useEffectEvent((event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !busy && !editing) {
      event.preventDefault()
      briefRef.current?.requestSubmit()
    }
  })

  useEffect(() => {
    const handler = (event) => onShortcut(event)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  async function download(format) {
    setDownloading(format)
    setError('')
    try {
      const name = `${slug(describeRequirements(result.form))}-rev-${revLetter(result.variant).toLowerCase()}`
      if (format === 'json') {
        downloadJSON(result.plan, `${name}.json`)
      } else {
        const title = `${result.plan.title} residence - rev ${revLetter(result.variant)}`.toUpperCase()
        downloadBlob(await exportPlan(result.plan, format, title), `${name}.${format}`)
      }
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
      const saved = await savePlan({ name: saveName, requirements: savedRequirements(result.form, result.variant), plan: result.plan })
      setSaveName(null)
      setNotice({ id: saved.id, name: saved.name })
    } catch (err) {
      setError(errorMessage(err, 'The plan could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  const drafting = busy ? <Drafting label={`Drafting rev ${revLetter(busy.variant)}`} /> : null

  function startEditing() {
    setFresh(false)
    setNotice(null)
    setSaveName(null)
    setEditing(true)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => boardRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }))
  }

  function finishEditing(plan, changes) {
    if (changes) {
      setResult({ ...result, plan, edited: true })
    }
    setEditing(false)
  }

  const actions = result && (saveName !== null ? (
    <form className="tb-save" onSubmit={save}>
      <label className="tb-label" htmlFor="plan-name">
        Name in your register
      </label>
      <input id="plan-name" className="field" value={saveName} maxLength={80} required autoFocus
        onChange={(event) => setSaveName(event.target.value)} />
      <div className="tb-save__buttons">
        <button type="submit" className="btn btn--ink btn--sm" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn btn--sm" onClick={() => setSaveName(null)}>
          Cancel
        </button>
      </div>
    </form>
  ) : (
    <>
      <button type="button" className="btn btn--ink" onClick={() => run(result.form, result.variant + 1)} disabled={Boolean(busy)}
        title="Same rooms, a different arrangement">
        <Shuffle />
        Another layout
        <span className="tb-actions__hint">rev {revLetter(result.variant + 1)}</span>
      </button>
      <div className="tb-actions__row tb-actions__row--2">
        <button type="button" className="btn" onClick={startEditing} disabled={Boolean(busy)}
          title="Move walls, add rooms, doors and windows">
          <Pencil />
          Edit
        </button>
        <button type="button" className="btn" onClick={() => setModel(true)} disabled={Boolean(busy)}
          title="The house in 3D, furnished, on its plot">
          <Cube />
          3D model
        </button>
      </div>
      <div className="tb-actions__row">
        {FORMATS.map(([format, title]) => (
          <button key={format} type="button" className="btn btn--sm" title={title} onClick={() => download(format)} disabled={Boolean(downloading)}>
            {downloading === format ? '…' : format.toUpperCase()}
          </button>
        ))}
      </div>
      {user ? (
        <button type="button" className="btn" onClick={() => setSaveName(describeRequirements(result.form))}>
          Save to my drawings
        </button>
      ) : (
        <Link to="/login" state={{ from: '/planner' }} className="btn">
          Sign in to save
        </Link>
      )}
      <button type="button" className="btn btn--quiet btn--sm" onClick={() => window.print()}>
        <Printer />
        Print the sheet
      </button>
    </>
  ))

  return (
    <div className={`wrap planner${editing && result ? ' planner--editing' : ''}`}>
      <aside className="planner__brief no-print">
        <BriefForm ref={briefRef} value={form} onChange={setForm} onSubmit={() => run(form, 0)} busy={Boolean(busy)} />
      </aside>

      <div ref={boardRef} className="planner__board">
        {error && (
          <div className="no-print">
            <Note onClose={() => setError('')}>{error}</Note>
          </div>
        )}
        {notice && (
          <div className="no-print">
            <Note kind="ok" title="Saved to your drawings" onClose={() => setNotice(null)}>
              “{notice.name}” is in your register. <Link to={`/plans/${notice.id}`}>Open it</Link> or{' '}
              <Link to="/plans">see all your drawings</Link>.
            </Note>
          </div>
        )}

        {editing && result ? (
          <PlanEditor
            plan={result.plan}
            project={`${result.plan.title} residence`}
            rev={result.variant}
            client={user?.name}
            date={result.at}
            unit={result.form?.plotUnit === 'm' ? 'm' : 'ft'}
            onDone={finishEditing}
            onCancel={() => setEditing(false)}
          />
        ) : result ? (
          <PlanSheet
            key={`${result.variant}-${result.at || result.plan.metrics.score}`}
            plan={result.plan}
            project={`${result.plan.title} residence`}
            rev={result.variant}
            client={user?.name}
            date={result.at}
            actions={actions}
            animate={fresh}
            overlay={drafting}
          />
        ) : (
          <EmptySheet overlay={drafting} />
        )}
        {model && result && (
          <Suspense fallback={<div className="model-fallback"><Loader label="Loading the 3D model" /></div>}>
            <ModelViewer plan={result.plan} title={`${result.plan.title} residence · rev ${revLetter(result.variant)}`}
              onClose={() => setModel(false)} />
          </Suspense>
        )}
      </div>
    </div>
  )
}
