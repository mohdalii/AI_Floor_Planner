// Geometry helpers for the plan drawings. Plans are in metres with y pointing
// away from the road (the entrance wall is y = 0); SVG y points down, so the
// drawings flip every y.

const f = (n) => Math.round(n * 1000) / 1000

// Font size (in metres) that fits `text` along `span` and across `across`.
// Narrow capitals run about 0.66 em per character.
export function fitText(text, span, across, max, em = 0.66) {
  const byLength = (span * 0.86) / Math.max(text.length, 1) / em
  return Math.max(0.09, Math.min(max, byLength, across * 0.3))
}

// Where a room's label goes and how big it is (plan coordinates). `along` and
// `thick` are the label block's extent along and across the text.
export function labelLayout(room) {
  const [x0, y0, x1, y1] = room.clear || [room.x, room.y, room.x + room.width, room.y + room.depth]
  const w = x1 - x0
  const h = y1 - y0
  const name = room.label.toUpperCase()
  const vertical = w < 1.3 && h > w * 1.6
  const span = vertical ? h : w
  const across = vertical ? w : h
  const size = fitText(name, span, across, 0.3)
  const sizeText = (room.size_label || '').replace(' x ', ' × ')
  const showSize = room.type !== 'passage' && Boolean(sizeText) && across > 0.95 && span > 1.0
  const small = Math.min(0.18, (span * 0.88) / Math.max(sizeText.length, 1) / 0.6, size * 0.78)
  return {
    name,
    sizeText,
    size,
    small,
    showSize,
    vertical,
    cx: (x0 + x1) / 2,
    cy: (y0 + y1) / 2,
    along: Math.max(name.length * size * 0.66, showSize ? sizeText.length * small * 0.6 : 0),
    thick: showSize ? size + small * 1.7 : size,
    clear: [x0, y0, x1, y1],
  }
}

// A spot for a keynote marker of radius r that keeps clear of the room's
// label: beside it, above or below it, or else just outside the building on
// the front or right side (the top and left carry dimensions).
export function keynoteSpot(room, building, r = 0.3) {
  const label = labelLayout(room)
  const [x0, y0, x1, y1] = label.clear
  const need = 2 * r + 0.16
  const halfX = (label.vertical ? label.thick : label.along) / 2
  const halfY = (label.vertical ? label.along : label.thick) / 2
  const left = label.cx - halfX - x0
  const right = x1 - (label.cx + halfX)
  const above = y1 - (label.cy + halfY)
  const below = label.cy - halfY - y0
  if (left >= need) return { at: [x0 + left / 2, label.cy], inside: true }
  if (right >= need) return { at: [x1 - right / 2, label.cy], inside: true }
  if (above >= need) return { at: [label.cx, y1 - above / 2], inside: true }
  if (below >= need) return { at: [label.cx, y0 + below / 2], inside: true }
  const gap = r + 0.32
  if (Math.abs(room.y) < 0.02) return { at: [label.cx, -gap], inside: false }
  if (Math.abs(room.x + room.width - building.width) < 0.02) return { at: [building.width + gap, label.cy], inside: false }
  return null
}

// Revision cloud around a rectangle given in screen coordinates (y down).
// The outline runs clockwise, so arcs with sweep flag 1 bulge outwards.
export function cloudPath(x0, y0, x1, y1, step = 0.34) {
  const points = []
  const edge = (ax, ay, bx, by) => {
    const length = Math.hypot(bx - ax, by - ay)
    const n = Math.max(2, Math.round(length / step))
    for (let i = 1; i <= n; i += 1) {
      points.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, length / n])
    }
  }
  edge(x0, y0, x1, y0)
  edge(x1, y0, x1, y1)
  edge(x1, y1, x0, y1)
  edge(x0, y1, x0, y0)
  let d = `M ${f(x0)} ${f(y0)}`
  for (const [x, y, segment] of points) {
    const r = f(segment * 0.62)
    d += ` A ${r} ${r} 0 0 1 ${f(x)} ${f(y)}`
  }
  return `${d} Z`
}

// Where the walls meet the back wall ('top') or the left wall ('left'):
// the breakpoints of a chain dimension along that side.
export function chainBreaks(rooms, side, width, depth, tolerance = 0.02) {
  const values = [0, side === 'top' ? width : depth]
  for (const r of rooms) {
    if (side === 'top' && Math.abs(r.y + r.depth - depth) < tolerance) {
      values.push(r.x, r.x + r.width)
    }
    if (side === 'left' && Math.abs(r.x) < tolerance) {
      values.push(r.y, r.y + r.depth)
    }
  }
  values.sort((a, b) => a - b)
  const breaks = []
  for (const v of values) {
    if (!breaks.length || v - breaks[breaks.length - 1] > 0.05) {
      breaks.push(v)
    }
  }
  return breaks
}

// Where you walk in from the road: the steps through the sit-out's railing,
// or the main door when there is no sit-out - not a side door added in the
// plan editor, even one in the front wall.
export function entryDoor(plan) {
  const doors = plan.doors || []
  const types = Object.fromEntries((plan.rooms || []).map((room) => [room.id, room.type]))
  const outside = doors.filter((door) => door.from === 'outside')
  return (
    outside.find((door) => types[door.room] === 'sitout') ||
    outside.find((door) => door.type === 'entrance') ||
    doors.find((door) => door.type === 'entrance') ||
    outside.find((door) => door.orientation === 'h' && Math.abs(door.position) < 1e-6) ||
    null
  )
}

// Failed checks as numbered revisions. A check that concerns most of the
// plan (or names no rooms) is clouded around the whole building.
export function redlinesFor(plan) {
  const ids = new Set((plan.rooms || []).map((room) => room.id))
  return (plan.checks || [])
    .filter((check) => !check.passed)
    .map((check, i) => {
      const rooms = (check.rooms || []).filter((id) => ids.has(id))
      return {
        n: i + 1,
        id: check.id,
        label: check.label,
        rooms,
        whole: rooms.length === 0 || rooms.length >= Math.max(3, ids.size * 0.6),
      }
    })
}

// ---------- model stages ----------

// Same rotation as the planner (program.rotate_box): turn the arrangement so
// that the entrance side is at the bottom.
export function rotateModelBox([cx, cy, w, h], side) {
  if (side === 'top') return [-cx, -cy, w, h]
  if (side === 'left') return [-cy, cx, h, w]
  if (side === 'right') return [cy, -cx, h, w]
  return [cx, cy, w, h]
}

function bounds(boxes) {
  const live = boxes.filter(Boolean)
  return {
    x0: Math.min(...live.map(([cx, , w]) => cx - w / 2)),
    y0: Math.min(...live.map(([, cy, , h]) => cy - h / 2)),
    x1: Math.max(...live.map(([cx, , w]) => cx + w / 2)),
    y1: Math.max(...live.map(([, cy, , h]) => cy + h / 2)),
  }
}

export function shortLabel(type, label = '') {
  if (type === 'front_door') return 'DOOR'
  if (type === 'living') return 'LIVING'
  if (type === 'passage') return 'PASSAGE'
  return label
    .toUpperCase()
    .replace('MASTER BEDROOM', 'MASTER')
    .replace('BEDROOM', 'BED')
    .replace('COMMON BATH', 'C. BATH')
    .replace('BATHROOM', 'BATH')
    .replace('BALCONY', 'BALC')
    .replace('STORAGE', 'STORE')
}

function entranceBox(door) {
  const along = (door.start + door.end) / 2
  const depth = Math.max(door.thickness || 0.23, 0.3)
  return door.orientation === 'v'
    ? [door.position, along, depth, door.end - door.start]
    : [along, door.position, door.end - door.start, depth]
}

// Boxes for the three stages - model prediction, solver, final plan - all in
// the final plan's frame (metres), so a room can be followed from one stage
// to the next. The model's normalised boxes are scaled (uniformly) to the
// building's area and centred on it.
export function processStages(plan) {
  const model = plan?.model
  if (!model || !Array.isArray(model.rooms) || model.rooms.length === 0 || !plan.building) {
    return null
  }
  const side = model.front_side || 'bottom'
  const { width: W, depth: D } = plan.building
  const raw = model.rooms.map((room) => rotateModelBox(room.raw, side))
  const solved = model.rooms.map((room) => rotateModelBox(room.solved, side))
  const core = solved.filter((_, i) => model.rooms[i].type !== 'front_door')
  const box = bounds(core.length ? core : solved)
  // the house, not the plot: on a plot with open ground it covers only part of it
  const house = plan.rooms?.length
    ? bounds(plan.rooms.map((r) => [r.x + r.width / 2, r.y + r.depth / 2, r.width, r.depth]))
    : { x0: 0, y0: 0, x1: W, y1: D }
  const area = plan.metrics?.built_up_area || W * D
  const scale = Math.sqrt(area / Math.max((box.x1 - box.x0) * (box.y1 - box.y0), 1e-6))
  const mx = (box.x0 + box.x1) / 2
  const my = (box.y0 + box.y1) / 2
  const hx = (house.x0 + house.x1) / 2
  const hy = (house.y0 + house.y1) / 2
  const place = ([cx, cy, w, h]) => [hx + (cx - mx) * scale, hy + (cy - my) * scale, w * scale, h * scale]

  const byModel = new Map()
  const extras = []
  for (const room of plan.rooms || []) {
    const index =
      Number.isInteger(room.model_index) && model.rooms[room.model_index]?.id === room.id
        ? room.model_index
        : model.rooms.findIndex((m) => m.id === room.id)
    if (index >= 0) {
      byModel.set(index, room)
    } else {
      extras.push(room)
    }
  }
  const finalBox = (room) => [room.x + room.width / 2, room.y + room.depth / 2, room.width, room.depth]
  const entrance = (plan.doors || []).find((door) => door.type === 'entrance')

  const entities = model.rooms.map((m, i) => {
    const room = byModel.get(i)
    let last = null
    if (room) {
      last = finalBox(room)
    } else if (m.type === 'front_door' && entrance) {
      last = entranceBox(entrance)
    }
    return { key: m.id || `${m.type}-${i}`, type: m.type, short: shortLabel(m.type, room?.label || m.label), boxes: [place(raw[i]), place(solved[i]), last] }
  })
  for (const room of extras) {
    entities.push({ key: room.id, type: room.type, short: shortLabel(room.type, room.label), boxes: [null, null, finalBox(room)] })
  }
  for (const entity of entities) {
    const sizes = entity.boxes.filter(Boolean).map(([, , w, h]) => fitText(entity.short, Math.max(w, 0.4), Math.max(h, 0.4), 0.42))
    entity.fontSize = Math.min(...sizes)
  }

  const passed = (plan.checks || []).filter((check) => check.passed).length
  return {
    entities,
    frame: bounds(entities.flatMap((entity) => entity.boxes)),
    stats: {
      rawOverlap: model.raw_overlap_rate,
      solvedOverlap: model.solved_overlap_rate,
      moved: model.rooms_moved_by_solver,
      style: model.layout_style,
      start: plan.planner?.start,
      passed,
      checks: (plan.checks || []).length,
    },
  }
}
