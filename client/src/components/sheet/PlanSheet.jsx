import { useId, useRef, useState } from 'react'
import PlanDrawing from '../drawing/PlanDrawing'
import { redlinesFor } from '../drawing/geometry'
import { formatArea, formatLakh } from '../../utils/format'
import Compliance from './Compliance'
import Estimate from './Estimate'
import Process from './Process'
import RoomSchedule from './RoomSchedule'
import TitleBlock from './TitleBlock'
import Zones from './Zones'
import './sheet.css'

const TABS = [
  { key: 'rooms', code: 'A-201', title: 'Room schedule' },
  { key: 'checks', code: 'A-301', title: 'Compliance' },
  { key: 'cost', code: 'A-401', title: 'Estimate' },
  { key: 'process', code: 'A-501', title: 'Process' },
]

function Readout({ room, labels }) {
  if (!room) {
    return <span className="readout__hint">Point at or tap a room for its size and where it opens from</span>
  }
  const from = room.entered_from === 'outside' ? 'the road' : labels[room.entered_from]
  return (
    <>
      <span className="readout__name">{room.label}</span>
      <span>{(room.size_label || '').replace(' x ', ' × ')}</span>
      <span>{formatArea(room.carpet_area)}</span>
      {from && <span>opens from {from}</span>}
    </>
  )
}

// A generated plan as a drawing set: the plan sheet with its title block,
// then the schedule, compliance, estimate and process sheets. `editor` turns
// the plan sheet into the plan editor: { toolbar, drawing (extra props for
// the drawing), readout }.
export default function PlanSheet({ plan, project, projectEditor, rev, client, date, actions, animate = false, overlay = null,
  editor = null }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [hovered, setHovered] = useState(null)
  const [tab, setTab] = useState('rooms')
  const [activeCheck, setActiveCheck] = useState(null)
  const indexRef = useRef(null)

  const redlines = redlinesFor(plan)
  const room = plan.rooms.find((r) => r.id === hovered)
  const labels = Object.fromEntries(plan.rooms.map((r) => [r.id, r.label]))
  const passed = plan.checks.filter((check) => check.passed).length
  const values = {
    rooms: `${plan.rooms.length} rooms`,
    checks: `${passed}/${plan.checks.length}`,
    cost: plan.cost ? formatLakh(plan.cost.total) : '—',
    process: plan.model ? '3 stages' : '—',
  }

  const showChecks = () => {
    setTab('checks')
    indexRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const onTabKey = (event) => {
    const i = TABS.findIndex((t) => t.key === tab)
    const moves = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }
    let next = null
    if (event.key in moves) next = TABS[(i + moves[event.key] + TABS.length) % TABS.length]
    if (event.key === 'Home') next = TABS[0]
    if (event.key === 'End') next = TABS[TABS.length - 1]
    if (next) {
      event.preventDefault()
      setTab(next.key)
      document.getElementById(`${uid}-tab-${next.key}`)?.focus()
    }
  }

  return (
    <div className="plan-set">
      <article className={`sheet plan-sheet${editor ? ' plan-sheet--editing' : ''}`} aria-label={`${project}, ground floor plan`}>
        <Zones />
        <div className="plan-sheet__grid">
          <div className="plan-sheet__drawing">
            {editor?.toolbar}
            <PlanDrawing plan={plan} animate={animate} activeRoom={hovered} onRoomHover={editor ? undefined : setHovered}
              redlines={redlines} activeRedline={activeCheck} className="plan-sheet__plan" {...editor?.drawing} />
            <p className="readout mono" aria-live={editor ? 'off' : 'polite'}>
              {editor ? editor.readout : <Readout room={room} labels={labels} />}
            </p>
            {overlay}
          </div>
          <TitleBlock plan={plan} project={project} projectEditor={projectEditor} rev={rev} client={client} date={date}
            actions={actions} onStamp={showChecks} />
        </div>
      </article>

      <section ref={indexRef} className="sheet index-sheet no-print" aria-label="Drawing sheets">
        <div className="sheet-index">
          <span className="eyebrow sheet-index__heading">Sheet index</span>
          <div role="tablist" aria-label="Sheets" aria-orientation="vertical" className="sheet-index__list">
            {TABS.map((t) => (
              <button key={t.key} id={`${uid}-tab-${t.key}`} type="button" role="tab" aria-selected={tab === t.key}
                aria-controls={`${uid}-panel`} tabIndex={tab === t.key ? 0 : -1} className="sheet-index__tab"
                onClick={() => setTab(t.key)} onKeyDown={onTabKey}>
                <span className="sheet-index__code mono">{t.code}</span>
                <span className="sheet-index__title">{t.title}</span>
                <span className="sheet-index__leader" aria-hidden="true" />
                <span className={`sheet-index__value mono${t.key === 'checks' && redlines.length ? ' is-red' : ''}`}>{values[t.key]}</span>
              </button>
            ))}
          </div>
        </div>
        <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${tab}`} className="index-sheet__panel">
          {tab === 'rooms' && <RoomSchedule plan={plan} activeRoom={hovered} onRoomHover={setHovered} />}
          {tab === 'checks' && <Compliance plan={plan} redlines={redlines} activeCheck={activeCheck} onActiveCheck={setActiveCheck} />}
          {tab === 'cost' && (plan.cost ? <Estimate cost={plan.cost} /> : <p className="muted">No estimate was saved with this plan.</p>)}
          {tab === 'process' && <Process plan={plan} />}
        </div>
      </section>
    </div>
  )
}
