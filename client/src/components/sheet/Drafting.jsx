import { useEffect, useState } from 'react'

// Shown over the sheet while a plan is generated: construction lines sweep
// the sheet and the real elapsed time ticks up.
export default function Drafting({ label = 'Drafting' }) {
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    const start = performance.now()
    const timer = setInterval(() => setElapsed(performance.now() - start), 100)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="drafting" role="status" aria-live="polite" aria-label={`${label}, please wait`}>
      <span className="drafting__line drafting__line--h" aria-hidden="true" />
      <span className="drafting__line drafting__line--v" aria-hidden="true" />
      <div className="drafting__card">
        <span className="eyebrow">{label}</span>
        <strong className="mono" aria-hidden="true">
          {(elapsed / 1000).toFixed(1)} s
        </strong>
        <span className="drafting__steps mono">model → solver → planner</span>
      </div>
    </div>
  )
}
