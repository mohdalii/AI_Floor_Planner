import { Check, RevTriangle } from './icons'

export function Loader({ label = 'Loading' }) {
  return (
    <span className="loader" role="status">
      <svg viewBox="0 0 40 14" width="40" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <path pathLength="1" d="M1 12 L8 3 L15 11 L22 3 L29 11 L36 3 L39 7" />
      </svg>
      {label}
    </span>
  )
}

export function PageLoader({ label = 'Loading' }) {
  return (
    <div className="page-loader">
      <Loader label={label} />
    </div>
  )
}

const TITLES = { redline: 'Redline', ok: 'Noted', info: 'Note' }

// An alert, written like a note on a drawing: errors are redlines.
export function Note({ kind = 'redline', title, children, onClose }) {
  return (
    <div className={`note note--${kind}`} role={kind === 'redline' ? 'alert' : 'status'}>
      <span className="note__mark">
        {kind === 'redline' ? <RevTriangle n="!" size={20} /> : kind === 'ok' ? <Check size={18} /> : <span className="mono">i</span>}
      </span>
      <div>
        <span className="note__title">{title || TITLES[kind]}</span>
        {children}
      </div>
      {onClose ? (
        <button type="button" className="note__close" onClick={onClose} aria-label="Dismiss">
          ×
        </button>
      ) : (
        <span />
      )}
    </div>
  )
}
