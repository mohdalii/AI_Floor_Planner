import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Cross, Download } from '../icons'
import { downloadBlob, slug } from '../../utils/format'
import { createEngine, webglAvailable } from './engine'
import './model3d.css'

const VIEWS = [
  ['aerial', 'Aerial'],
  ['front', 'Front'],
  ['corner', 'Corner'],
  ['top', 'Top'],
]
const MODES = [
  ['cutaway', 'Cutaway'],
  ['full', 'With roof'],
]
const SUNS = [
  ['morning', 'Morning'],
  ['noon', 'Noon'],
  ['evening', 'Evening'],
]

function Choice({ label, value, options, onChange }) {
  return (
    <div className="model-seg" role="radiogroup" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  )
}

// The plan as a 3D model, full screen: a cutaway of the furnished house on
// its plot, or the house with its roof on, to turn round, zoom into and
// download.
export default function ModelViewer({ plan, title, onClose }) {
  const stageRef = useRef(null)
  const engineRef = useRef(null)
  const [supported] = useState(() => webglAvailable())
  const [mode, setMode] = useState('cutaway')
  const [furniture, setFurniture] = useState(true)
  const [labels, setLabels] = useState(true)
  const [sun, setSun] = useState('morning')
  const [view, setView] = useState('aerial')
  const [saving, setSaving] = useState('')
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (!supported) return undefined
    const engine = createEngine(stageRef.current)
    engineRef.current = engine
    return () => {
      engineRef.current = null
      engine.dispose()
    }
  }, [supported])

  useEffect(() => {
    engineRef.current?.setModel(plan, { mode, furniture })
  }, [plan, mode, furniture, supported])

  useEffect(() => {
    engineRef.current?.setLabels(labels)
  }, [labels, supported])

  useEffect(() => {
    engineRef.current?.setSun(sun)
  }, [sun, supported])

  // the page behind stays put while the model is open
  useEffect(() => {
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = before
    }
  }, [])

  const onKey = useEffectEvent((event) => {
    if (event.key === 'Escape') onClose()
  })
  useEffect(() => {
    const handler = (event) => onKey(event)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const look = (name) => {
    setView(name)
    engineRef.current?.setView(name)
  }

  const chooseMode = (next) => {
    setMode(next)
    setLabels(next === 'cutaway')
  }

  const save = async (kind) => {
    const engine = engineRef.current
    if (!engine) return
    setSaving(kind)
    setProblem('')
    try {
      const blob = kind === 'glb' ? await engine.exportGLB() : await engine.snapshot()
      downloadBlob(blob, `${slug(title)}-3d.${kind}`)
    } catch {
      setProblem(kind === 'glb' ? 'The 3D file could not be made.' : 'The picture could not be made.')
    } finally {
      setSaving('')
    }
  }

  return createPortal(
    <div className="model-viewer" role="dialog" aria-modal="true" aria-label={`3D model: ${title}`}>
      <header className="model-bar">
        <div className="model-bar__title">
          <span className="model-bar__eyebrow">3D model</span>
          <strong>{title}</strong>
        </div>
        <div className="model-bar__controls">
          <Choice label="View" value={view} options={VIEWS} onChange={look} />
          <Choice label="Model" value={mode} options={MODES} onChange={chooseMode} />
          <div className="model-seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={furniture} onClick={() => setFurniture(!furniture)}>
              Furniture
            </button>
            <button type="button" aria-pressed={labels} onClick={() => setLabels(!labels)}>
              Labels
            </button>
          </div>
          <Choice label="Sun" value={sun} options={SUNS} onChange={setSun} />
          <div className="model-seg" role="group" aria-label="Download">
            <button type="button" onClick={() => save('glb')} disabled={Boolean(saving) || !supported}
              title="The model for Blender, SketchUp or any 3D viewer">
              <Download size={14} />
              {saving === 'glb' ? '…' : 'GLB'}
            </button>
            <button type="button" onClick={() => save('png')} disabled={Boolean(saving) || !supported} title="This view as a picture">
              <Download size={14} />
              {saving === 'png' ? '…' : 'PNG'}
            </button>
          </div>
        </div>
        <button type="button" className="model-bar__close" onClick={onClose} aria-label="Close the 3D model">
          <Cross size={18} />
        </button>
      </header>
      <div ref={stageRef} className="model-stage">
        {!supported && (
          <p className="model-message">
            This browser can't draw 3D graphics (WebGL 2 is switched off or not supported). Try a current Chrome, Edge or Firefox.
          </p>
        )}
        {problem && <p className="model-message model-message--bad">{problem}</p>}
      </div>
      <footer className="model-foot">
        <span>Drag to turn · right-drag or two fingers to move · scroll or pinch to zoom</span>
        <span>{mode === 'cutaway' ? 'Walls cut at 2.4 m to show the rooms' : 'Flat roof with parapet and sunshades'}</span>
      </footer>
    </div>,
    document.body,
  )
}
