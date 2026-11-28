import { useState } from 'react'
import { formatArea, formatLakh, formatMetres, formatSqft } from '../utils/format'
import ChecksList from './ChecksList'
import CostPanel from './CostPanel'
import ModelStages from './ModelStages'
import PlanViewer from './PlanViewer'
import RoomSchedule from './RoomSchedule'

const TABS = [
  ['rooms', 'Rooms'],
  ['checks', 'Checks'],
  ['cost', 'Cost estimate'],
  ['stages', 'How it was generated'],
]

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-lg bg-stone-50 px-3 py-2">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="text-sm font-semibold text-stone-800">{value}</p>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
    </div>
  )
}

export default function PlanResult({ plan, heading, actions }) {
  const [hovered, setHovered] = useState(null)
  const [tab, setTab] = useState('rooms')
  const room = plan.rooms.find((r) => r.id === hovered)
  const passed = plan.checks.filter((check) => check.passed).length
  const { width, depth } = plan.building
  const metrics = plan.metrics
  const labels = Object.fromEntries(plan.rooms.map((r) => [r.id, r.label]))

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-stone-900">{heading || `${plan.title} floor plan`}</h2>
            <p className="text-sm text-stone-500">
              {formatMetres(width)} × {formatMetres(depth)} building
              {plan.site && plan.site.x > 0.01 ? ` on a ${formatMetres(plan.site.width)} × ${formatMetres(plan.site.depth)} plot` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Built-up area" value={formatArea(metrics.built_up_area)} sub={formatSqft(metrics.built_up_area)} />
          <Stat label="Carpet area" value={formatArea(metrics.carpet_area)} sub={formatSqft(metrics.carpet_area)} />
          <Stat label="Estimated cost" value={formatLakh(plan.cost.total)} sub={`${plan.cost.tiers[plan.cost.quality].label} quality`} />
          <Stat
            label="Checks"
            value={`${passed} of ${plan.checks.length} passed`}
            sub={passed === plan.checks.length ? 'Ready to refine with an architect' : 'See the Checks tab'}
          />
        </div>

        <div className="mt-4">
          <PlanViewer plan={plan} activeRoom={hovered} onRoomHover={setHovered} className="mx-auto h-auto max-h-[75vh] w-full" />
          <p className="mt-2 min-h-5 text-center text-xs" aria-live="polite">
            {room ? (
              <>
                <span className="font-semibold text-stone-800">{room.label}</span>
                <span className="text-stone-600">
                  {' '}· {room.size_label} · {formatArea(room.carpet_area)}
                  {room.entered_from && room.entered_from !== 'outside' ? ` · opens from ${labels[room.entered_from]}` : ''}
                </span>
              </>
            ) : (
              <span className="text-stone-400">Hover over a room for its size and where it opens from</span>
            )}
          </p>
        </div>
      </section>

      <section className="card">
        <div className="flex gap-1 overflow-x-auto border-b border-stone-200 px-2" role="tablist">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`-mb-px border-b-2 px-3 py-3 text-sm whitespace-nowrap ${
                tab === key ? 'border-teal-700 font-medium text-teal-800' : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              {label}
              {key === 'checks' && passed < plan.checks.length && (
                <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{plan.checks.length - passed}</span>
              )}
            </button>
          ))}
        </div>
        <div className="p-4 sm:p-6">
          {tab === 'rooms' && <RoomSchedule plan={plan} activeRoom={hovered} onRoomHover={setHovered} />}
          {tab === 'checks' && <ChecksList checks={plan.checks} />}
          {tab === 'cost' && <CostPanel cost={plan.cost} />}
          {tab === 'stages' && <ModelStages plan={plan} />}
        </div>
      </section>
    </div>
  )
}
