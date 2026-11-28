import { ROOM_COLOR } from '../utils/format'

// Same rotation as the planner: turn the arrangement so the entrance faces down.
function rotate([cx, cy, w, h], side) {
  if (side === 'top') return [-cx, -cy, w, h]
  if (side === 'left') return [-cy, cx, h, w]
  if (side === 'right') return [cy, -cx, h, w]
  return [cx, cy, w, h]
}

function BoxDiagram({ items }) {
  const xs = items.flatMap(({ box: [cx, , w] }) => [cx - w / 2, cx + w / 2])
  const ys = items.flatMap(({ box: [, cy, , h] }) => [cy - h / 2, cy + h / 2])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const pad = 0.04 * Math.max(maxX - minX, maxY - minY)
  const stroke = 0.004 * Math.max(maxX - minX, maxY - minY)
  return (
    <svg
      viewBox={`${minX - pad} ${-(maxY + pad)} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`}
      className="aspect-square w-full rounded-lg bg-stone-50"
    >
      {items.map(({ key, type, label, box: [cx, cy, w, h] }) => (
        <rect key={key} x={cx - w / 2} y={-(cy + h / 2)} width={w} height={h}
          fill={ROOM_COLOR[type]} fillOpacity={0.55} stroke="#292524" strokeWidth={stroke}>
          <title>{label}</title>
        </rect>
      ))}
    </svg>
  )
}

export default function ModelStages({ plan }) {
  const { model } = plan
  if (!model) {
    return <p className="text-sm text-stone-500">Generation details are not available for this plan.</p>
  }
  const side = model.front_side || 'bottom'
  const items = (field) =>
    model.rooms.map((room, i) => ({ key: `${room.id}-${i}`, type: room.type, label: room.label, box: rotate(room[field], side) }))
  const finalItems = plan.rooms.map((room) => ({
    key: room.id,
    type: room.type,
    label: room.label,
    box: [room.x + room.width / 2, room.y + room.depth / 2, room.width, room.depth],
  }))
  const passed = plan.checks.filter((check) => check.passed).length
  const types = [...new Set(plan.rooms.map((room) => room.type).concat('front_door'))]

  const stages = [
    {
      title: '1. Model prediction',
      body: `The transformer, trained on ResPlan floor plans, predicts a box for every room. ${Math.round(model.raw_overlap_rate * 100)}% of room pairs overlap.`,
      items: items('raw'),
    },
    {
      title: '2. Rule-based solver',
      body: `Overlaps removed and house rules applied (attached baths, kitchen by the hall, door and balconies outside). ${model.rooms_moved_by_solver} rooms moved.`,
      items: items('solved'),
    },
    {
      title: '3. Space planner',
      body: `Rooms sized to NBC 2016 and arranged to fill the building, with passages, doors and windows. ${passed}/${plan.checks.length} checks pass.`,
      items: finalItems,
    },
  ]

  return (
    <div>
      <div className="grid gap-4 md:grid-cols-3">
        {stages.map((stage) => (
          <figure key={stage.title}>
            <BoxDiagram items={stage.items} />
            <figcaption className="mt-2">
              <p className="text-sm font-semibold text-stone-800">{stage.title}</p>
              <p className="text-xs text-stone-500">{stage.body}</p>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
        {types.map((type) => (
          <span key={type} className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm" style={{ background: ROOM_COLOR[type], opacity: 0.7 }} />
            {type.replace('_', ' ')}
          </span>
        ))}
      </div>
      <p className="mt-3 text-xs text-stone-500">
        All three are drawn with the entrance at the bottom. Layout style {model.layout_style}; the planner started from the {plan.planner?.start || 'model arrangement'}.
      </p>
    </div>
  )
}
