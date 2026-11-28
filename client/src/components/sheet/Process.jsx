import { useEffect, useMemo, useState } from 'react'
import StageDiagram from '../drawing/StageDiagram'
import { processStages } from '../drawing/geometry'

const pct = (rate) => `${Math.round((rate || 0) * 100)}%`

const STEPS = [
  {
    title: 'Model prediction',
    text: (s) =>
      `The transformer proposes a box for every room from the room counts alone. ${pct(s.rawOverlap)} of room pairs overlap - the darker areas are rooms on top of each other.`,
  },
  {
    title: 'Rule-based solver',
    text: (s) =>
      `Overlaps are pushed apart and the house rules applied: attached baths beside their bedroom, the kitchen by the hall, the door and balconies on the outside. ${s.moved} rooms moved; ${pct(s.solvedOverlap)} still overlap.`,
  },
  {
    title: 'Space planner',
    text: (s) =>
      `Rooms are sized to the NBC 2016 minimums and arranged to fill the building exactly, with passages, doors and windows. ${s.passed} of ${s.checks} checks pass.`,
  },
]

// Follow the rooms from the model's guess to the finished plan. The same
// rooms move between stages; the dashed outlines show the previous stage.
export default function Process({ plan }) {
  const stages = useMemo(() => processStages(plan), [plan])
  const [stage, setStage] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [onion, setOnion] = useState(true)

  useEffect(() => {
    if (!playing) {
      return undefined
    }
    const timer = setTimeout(() => {
      if (stage >= 2) {
        setPlaying(false)
      } else {
        setStage(stage + 1)
      }
    }, stage >= 2 ? 200 : 1600)
    return () => clearTimeout(timer)
  }, [playing, stage])

  if (!stages) {
    return <p className="muted">The generation stages were not saved with this plan.</p>
  }

  const pick = (n) => {
    setPlaying(false)
    setStage(n)
  }

  const play = () => {
    setStage(0)
    setPlaying(true)
  }

  return (
    <div className="process">
      <div className="process__steps">
        <ol role="tablist" aria-label="Generation stages">
          {STEPS.map((step, i) => (
            <li key={step.title} role="presentation">
              <button type="button" role="tab" aria-selected={stage === i} className="process__step" onClick={() => pick(i)}>
                <span className="process__n mono">{i + 1}</span>
                <span>
                  <span className="process__title">{step.title}</span>
                  <span className="process__text">{step.text(stages.stats)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="process__controls">
          <button type="button" className="btn btn--sm" onClick={play} disabled={playing}>
            {playing ? 'Playing…' : 'Play 1 → 3'}
          </button>
          <label className="process__onion">
            <input type="checkbox" checked={onion} onChange={(event) => setOnion(event.target.checked)} />
            Show the previous stage
          </label>
        </div>
        <p className="process__meta mono">
          Layout style {stages.stats.style ?? '—'} · search started from the {stages.stats.start || 'model arrangement'}
        </p>
      </div>
      <figure className="process__figure">
        <StageDiagram stages={stages} plan={plan} stage={stage} onion={onion} />
        <figcaption className="eyebrow">
          Stage {stage + 1} of 3 · {STEPS[stage].title} · entrance at the bottom
        </figcaption>
      </figure>
    </div>
  )
}
