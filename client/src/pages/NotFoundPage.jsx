import { Link } from 'react-router-dom'
import { cloudPath } from '../components/drawing/geometry'
import { ArrowLeft } from '../components/icons'
import './pages.css'

export default function NotFoundPage() {
  return (
    <div className="wrap missing">
      <div className="sheet missing__sheet">
        <svg viewBox="0 0 340 150" className="missing__art" aria-hidden="true">
          <path className="missing__cloud" d={cloudPath(24, 22, 316, 128, 26)} />
          <text className="missing__code" x="170" y="96" textAnchor="middle">A-404</text>
          <polygon className="missing__tag" points="316,4 296,40 336,40" />
          <text className="missing__n" x="316" y="34" textAnchor="middle">1</text>
        </svg>
        <span className="eyebrow">Redline</span>
        <h1 className="display missing__title">Sheet missing from the set</h1>
        <p className="muted">The page you asked for is not in this drawing set.</p>
        <Link to="/" className="btn btn--ink">
          <ArrowLeft />
          Back to the cover sheet
        </Link>
      </div>
    </div>
  )
}
