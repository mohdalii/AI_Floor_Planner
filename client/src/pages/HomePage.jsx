import { useState } from 'react'
import { Link } from 'react-router-dom'
import samplePlan from '../assets/sample-plan.json'
import PlanDrawing from '../components/drawing/PlanDrawing'
import StageDiagram from '../components/drawing/StageDiagram'
import { entryDoor, keynoteSpot, processStages } from '../components/drawing/geometry'
import { ArrowRight, RoomGlyph } from '../components/icons'
import { formatSqft } from '../utils/format'
import './pages.css'

const STAGES = processStages(samplePlan)

// Keynotes point at real features of the sample plan. Markers sit where they
// keep clear of the room labels; a room with no clear spot is skipped in
// favour of another of the same kind.
function buildKeynotes(plan) {
  const notes = []
  const add = (room, at, text) => notes.push({ n: notes.length + 1, room: room.id, at, text })
  const pick = (test) => {
    for (const room of plan.rooms.filter(test)) {
      const spot = keynoteSpot(room, plan.building)
      if (spot) return [room, spot.at]
    }
    return null
  }

  const entrance = entryDoor(plan)
  const living = plan.rooms.find((room) => room.type === 'living')
  const sitout = plan.rooms.find((room) => room.type === 'sitout')
  if (entrance && living) {
    add(sitout || living, [(entrance.start + entrance.end) / 2 - 0.7, -0.62],
      sitout
        ? 'Sit-out on the road side; the main door opens from it into the living / dining hall.'
        : 'Entrance on the road side, straight into the living / dining hall.')
  }
  const stores = plan.rooms.filter((room) => room.type === 'storage')
  const notesFor = [
    [(room) => room.master, 'Master bedroom with its own bath. Every bedroom opens off the hall or a passage, never through another room.'],
    [(room) => room.type === 'kitchen', 'Kitchen beside the dining area and opening onto it.'],
    [(room) => room.type === 'bathroom' && !room.attached_to, 'A common bath off the hall for guests; attached baths stay inside their bedroom.'],
    [(room) => room.type === 'balcony', 'Balconies sit on outside walls, behind a railing (the double line).'],
    [(room) => room.type === 'storage' && stores.length === 1, 'The only store room opens off the kitchen.'],
  ]
  for (const [test, text] of notesFor) {
    const found = pick(test)
    if (found) add(found[0], found[1], text)
  }
  return notes
}

const KEYNOTES = buildKeynotes(samplePlan)

const FIGURES = [
  ['17,000', 'real plans the model learnt from'],
  ['463k', 'parameters in the transformer'],
  ['9–12', 'checks run on every plan'],
  ['1–3 s', 'to draw a plan'],
]

const pct = (rate) => `${Math.round((rate || 0) * 100)}%`

const STEPS = STAGES
  ? [
      {
        title: 'Transformer',
        text: `RoomGeometryV4, trained on the ResPlan dataset, predicts a box for every room from the counts alone. Its boxes overlap - ${pct(STAGES.stats.rawOverlap)} of pairs here.`,
        stage: 0,
      },
      {
        title: 'Solver',
        text: `A rule-based solver pushes the rooms apart and applies the house rules: attached baths, kitchen by the hall, door and balconies outside. ${STAGES.stats.moved} rooms moved.`,
        stage: 1,
      },
      {
        title: 'Space planner',
        text: 'A slicing-tree search sizes the rooms to NBC 2016, fills the building with no wasted space and adds doors, windows and passages.',
        stage: 2,
      },
    ]
  : []

const DELIVERABLES = [
  ['A-101', 'Floor plan', 'SVG · PNG', 'Walls, doors, windows and dimensions in feet and inches - in the browser, or as a CAD-style PNG with furniture.'],
  ['A-102', 'CAD drawing', 'DXF', 'Layered DXF (walls, doors, glazing, railings, dimensions) that opens in AutoCAD.'],
  ['A-201', 'Room schedule', 'm² · sq ft', 'Clear size, carpet area and the room each door opens from, for every room.'],
  ['A-301', 'Compliance', '9–12 checks', 'NBC 2016 minimum sizes, access, privacy, daylight and entrance - anything that fails is clouded in red.'],
  ['A-401', 'Estimate', '₹', 'Basic, standard and premium construction costs, the share of each trade, and cement and steel quantities.'],
  ['A-501', 'Process', '3 stages', 'The model’s guess, the solver’s fix and the final plan, so you can see what each stage did.'],
]

const SAMPLE_REQ = samplePlan.requirements || {}
const BRIEF = [
  ['bedroom', `${SAMPLE_REQ.bedrooms ?? 3} bedrooms`],
  ['bathroom', `${SAMPLE_REQ.bathrooms ?? 2} bathrooms`],
  ['balcony', `${SAMPLE_REQ.balconies ?? 2} balconies`],
  ['storage', `${SAMPLE_REQ.storages ?? 1} store room`],
  ['living', SAMPLE_REQ.halls > 1 ? 'Living room + family hall' : SAMPLE_REQ.separate_dining ? 'Living room' : 'Living / dining'],
  ...(SAMPLE_REQ.separate_dining ? [['dining', 'Dining room']] : []),
  ...(SAMPLE_REQ.sitout ? [['sitout', 'Sit-out at the entrance']] : []),
  ['kitchen', 'Kitchen'],
]

export default function HomePage() {
  const [active, setActive] = useState(null)
  const activeRoom = KEYNOTES.find((note) => note.n === active)?.room ?? null
  const { width: W, depth: D } = samplePlan.building

  return (
    <div className="home">
      <section className="wrap hero">
        <div className="hero__copy">
          <span className="eyebrow">Residential plan generator · NBC 2016 · ₹</span>
          <h1 className="display hero__title">
            Rooms in.
            <br />
            Drawings out.
          </h1>
          <p className="hero__lede">
            Say how many bedrooms, bathrooms and balconies you need, and the plot you have. A transformer trained on real floor
            plans proposes the layout; a solver and a space planner turn it into walls, doors and windows that meet NBC 2016 room
            sizes - with a CAD file, a room schedule and a cost estimate.
          </p>
          <div className="hero__cta">
            <Link to="/planner" className="btn btn--ink btn--lg">
              Start a brief
              <ArrowRight />
            </Link>
            <a href="#process" className="btn btn--lg">
              How it works
            </a>
          </div>
          <dl className="figures">
            {FIGURES.map(([value, label]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="mono">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <figure className="sheet hero__sheet">
          <div className="hero__drawing">
            <PlanDrawing plan={samplePlan} animate keynotes={KEYNOTES} activeKeynote={active} activeRoom={activeRoom} />
          </div>
          <figcaption className="keynotes">
            <span className="eyebrow">
              Keynotes · a generated 3 BHK, {W.toFixed(1)} × {D.toFixed(1)} m, {formatSqft(samplePlan.metrics.built_up_area)}
            </span>
            <ol>
              {KEYNOTES.map((note) => (
                <li key={note.n} className={active === note.n ? 'is-active' : undefined} onMouseEnter={() => setActive(note.n)}
                  onMouseLeave={() => setActive(null)}>
                  <span className="keynotes__n mono" aria-hidden="true">
                    {note.n}
                  </span>
                  {note.text}
                </li>
              ))}
            </ol>
          </figcaption>
        </figure>
      </section>

      <section id="process" className="wrap section">
        <header className="section__head">
          <span className="eyebrow">Sheet A-501 · process</span>
          <h2 className="heading section__title">How a plan gets drawn</h2>
          <p className="muted">The same 3 BHK as above, stage by stage. Boxes are drawn with the entrance at the bottom.</p>
        </header>
        <ol className="steps">
          <li className="sheet step">
            <span className="step__n mono">01</span>
            <h3 className="step__title">Brief</h3>
            <ul className="step__brief">
              {BRIEF.map(([type, label]) => (
                <li key={label}>
                  <RoomGlyph type={type} size={22} />
                  {label}
                </li>
              ))}
            </ul>
            <p className="step__text">You choose the rooms - up to 5 bedrooms - and, if you like, the plot. That is all the model sees.</p>
          </li>
          {STEPS.map((step, i) => (
            <li key={step.title} className="sheet step">
              <span className="step__n mono">{String(i + 2).padStart(2, '0')}</span>
              <h3 className="step__title">{step.title}</h3>
              <div className="step__figure">
                <StageDiagram stages={STAGES} plan={samplePlan} stage={step.stage} labels={false} />
              </div>
              <p className="step__text">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="wrap section">
        <div className="sheet drawing-list">
          <header className="section__head">
            <span className="eyebrow">Drawing list</span>
            <h2 className="heading section__title">What every plan comes with</h2>
          </header>
          <ul>
            {DELIVERABLES.map(([code, title, format, text]) => (
              <li key={code} className="drawing-list__item">
                <span className="drawing-list__code mono">{code}</span>
                <span className="drawing-list__title">{title}</span>
                <span className="drawing-list__leader" aria-hidden="true" />
                <span className="drawing-list__format mono">{format}</span>
                <span className="drawing-list__text">{text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="wrap section">
        <div className="sheet closing">
          <div>
            <h2 className="display closing__title">Draw your first plan</h2>
            <p className="muted">No account needed. Sign in only to keep plans in your register.</p>
          </div>
          <Link to="/planner" className="btn btn--ink btn--lg">
            Start a brief
            <ArrowRight />
          </Link>
        </div>
      </section>
    </div>
  )
}
