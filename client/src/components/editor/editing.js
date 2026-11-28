// The geometry behind the plan editor. Every function here is pure: it takes
// a plan (metres, origin at the front-left corner, y away from the road) and
// returns a new one. The server redraws the walls, clear sizes, checks and
// cost from the rooms, doors and windows these functions produce.

export const IN = 0.0254
export const GRID = 3 * IN // wall lines snap to a 3" grid
export const EPS = 1e-6
export const MIN_ROOM = 0.9 // the smallest a room side can be dragged to
const ON_LINE = 1e-4 // how close a door must be to a wall line to be in it
const CORNER = 0.25 // doors and windows keep this clear of a wall's ends
const WALL_BAND = 0.24 // half the hit area of a wall line, besides the tolerance

export const ROOM_TYPES = [
  { type: 'bedroom', label: 'Bedroom' },
  { type: 'bathroom', label: 'Bath' },
  { type: 'kitchen', label: 'Kitchen' },
  { type: 'living', label: 'Living Room' },
  { type: 'dining', label: 'Dining' },
  { type: 'family', label: 'Family Hall' },
  { type: 'balcony', label: 'Balcony' },
  { type: 'sitout', label: 'Sit-out' },
  { type: 'storage', label: 'Store' },
  { type: 'passage', label: 'Passage' },
  { type: 'other', label: 'Room' },
  { type: 'parking', label: 'Car Parking' },
]
const BASE_LABEL = Object.fromEntries(ROOM_TYPES.map(({ type, label }) => [type, label]))
// labels the generator gives each type: a room keeping one of these takes the
// new type's label when its type is changed
const STOCK_LABELS = {
  living: ['Living Room', 'Living / Dining', 'Living', 'Hall'],
  bedroom: ['Bedroom', 'Master Bedroom'],
  bathroom: ['Bath', 'Common Bath', 'Bathroom'],
  kitchen: ['Kitchen'],
  balcony: ['Balcony'],
  storage: ['Store', 'Storage'],
  dining: ['Dining'],
  family: ['Family Hall'],
  sitout: ['Sit-out'],
  passage: ['Passage'],
  other: ['Room'],
}
export const RAILED = ['balcony', 'sitout'] // open-air: railings, no windows

// standard door widths by the room the door opens into
export const DOOR_WIDTH = {
  living: 42 * IN,
  entrance: 42 * IN,
  bedroom: 36 * IN,
  kitchen: 36 * IN,
  balcony: 36 * IN,
  sitout: 36 * IN,
  passage: 36 * IN,
  other: 36 * IN,
  bathroom: 30 * IN,
  storage: 30 * IN,
  dining: 1.2,
  family: 1.2,
}
export const ARCH_WIDTH = 1.2 // an opening without a door, or the steps out of a sit-out
export const WINDOW_WIDTH = {
  living: 1.8,
  family: 1.5,
  dining: 1.2,
  bedroom: 1.5,
  kitchen: 1.2,
  other: 1.2,
  passage: 0.9,
  bathroom: 0.6,
  storage: 0.6,
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)
const overlapLength = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0)

export const box = (r) => [r.x, r.y, r.x + r.width, r.y + r.depth]

function withBox(r, [x0, y0, x1, y1]) {
  return { ...r, x: x0, y: y0, width: x1 - x0, depth: y1 - y0 }
}

export function rectsOverlap(a, b) {
  return overlapLength(a[0], a[2], b[0], b[2]) > EPS && overlapLength(a[1], a[3], b[1], b[3]) > EPS
}

const inside = ([x0, y0, x1, y1], [x, y]) => x > x0 && x < x1 && y > y0 && y < y1

// the car parking is moved and resized like a room, but has no walls
export function parkings(plan) {
  return (plan.open_spaces || []).filter((space) => space.type === 'parking')
}

export function findItem(plan, id) {
  return plan.rooms.find((r) => r.id === id) || parkings(plan).find((p) => p.id === id) || null
}

function updateItem(plan, id, change) {
  if (plan.rooms.some((r) => r.id === id)) {
    return { ...plan, rooms: plan.rooms.map((r) => (r.id === id ? change(r) : r)) }
  }
  return { ...plan, open_spaces: (plan.open_spaces || []).map((s) => (s.id === id ? change(s) : s)) }
}

// the eight drag handles of a selected room: [name, x, y]
const HANDLES = { nw: [0, 1], n: [0.5, 1], ne: [1, 1], e: [1, 0.5], se: [1, 0], s: [0.5, 0], sw: [0, 0], w: [0, 0.5] }

export function handlePoints([x0, y0, x1, y1]) {
  return Object.entries(HANDLES).map(([name, [fx, fy]]) => [name, x0 + fx * (x1 - x0), y0 + fy * (y1 - y0)])
}

// ---------- walls ----------

// Stretches of a room's edges, split where the room on the other side
// changes: { o, c, s, e, inward, room, other }. inward is +1 when the room
// lies on the higher-coordinate side of the line; other is null where the
// stretch faces outside. The same as the planner's Geometry.edge_parts.
export function edgeParts(rooms, room) {
  const [x0, y0, x1, y1] = box(room)
  const sides = [
    ['v', x0, y0, y1, 1],
    ['v', x1, y0, y1, -1],
    ['h', y0, x0, x1, 1],
    ['h', y1, x0, x1, -1],
  ]
  const parts = []
  for (const [o, c, s, e, inward] of sides) {
    const covered = []
    for (const other of rooms) {
      if (other.id === room.id) continue
      const [ox0, oy0, ox1, oy1] = box(other)
      const edge = o === 'v' ? (inward > 0 ? ox1 : ox0) : inward > 0 ? oy1 : oy0
      const [lo, hi] = o === 'v' ? [oy0, oy1] : [ox0, ox1]
      if (Math.abs(edge - c) < EPS) {
        const a = Math.max(s, lo)
        const b = Math.min(e, hi)
        if (b - a > EPS) covered.push([a, b, other.id])
      }
    }
    covered.sort((p, q) => p[0] - q[0])
    let cursor = s
    for (const [a, b, id] of covered) {
      if (a > cursor + EPS) parts.push({ o, c, s: cursor, e: a, inward, room: room.id, other: null })
      if (b > cursor + EPS) {
        parts.push({ o, c, s: Math.max(a, cursor), e: b, inward, room: room.id, other: id })
        cursor = b
      }
    }
    if (e > cursor + EPS) parts.push({ o, c, s: cursor, e, inward, room: room.id, other: null })
  }
  return parts
}

const partsCache = new WeakMap()

// every stretch of wall in the plan, from each room's side
export function wallParts(plan) {
  let parts = partsCache.get(plan)
  if (!parts) {
    parts = plan.rooms.flatMap((room) => edgeParts(plan.rooms, room))
    partsCache.set(plan, parts)
  }
  return parts
}

const onLine = (item, o, c) => item.orientation === o && Math.abs(item.position - c) < ON_LINE

// the stretch of wall a door or window is in, from its room's side
export function partOf(plan, item) {
  const mid = (item.start + item.end) / 2
  return (
    wallParts(plan).find(
      (p) => p.room === item.room && onLine(item, p.o, p.c) && p.s - EPS <= mid && mid <= p.e + EPS,
    ) || null
  )
}

// the opening that takes a whole stretch of wall down, if there is one
export function openingOn(plan, part) {
  return (
    plan.doors.find(
      (d) => d.type === 'opening' && onLine(d, part.o, part.c) && d.start <= part.s + 0.02 && d.end >= part.e - 0.02,
    ) || null
  )
}

// ---------- what is under the pointer ----------

function across(item, [x, y]) {
  return item.orientation === 'v' ? [x - item.position, y] : [y - item.position, x]
}

function onOpening(item, p, tol) {
  const [offset, along] = across(item, p)
  return along >= item.start - tol && along <= item.end + tol && Math.abs(offset) <= WALL_BAND + tol
}

function inSwing(door, [x, y]) {
  if (door.type === 'opening' || !door.hinge || !door.swing) return false
  const [hx, hy] = door.hinge
  if (Math.hypot(x - hx, y - hy) > door.width) return false
  const angle = ((Math.atan2(y - hy, x - hx) * 180) / Math.PI + 360) % 360
  return (angle - door.swing[0] + 720) % 360 <= 90
}

// What is at plan point p: a door or window, a stretch of wall (from the side
// of the line the pointer is on), a room or the parking. tol is in metres.
export function hitTest(plan, p, tol, { openings = true, walls = true, rooms = true } = {}) {
  if (openings) {
    const door = plan.doors.find((d) => onOpening(d, p, tol)) || plan.doors.find((d) => inSwing(d, p))
    if (door) return { kind: 'door', id: door.id }
    const win = plan.windows.find((w) => onOpening(w, p, tol))
    if (win) return { kind: 'window', id: win.id }
  }
  if (walls) {
    let best = null
    for (const part of wallParts(plan)) {
      const [offset, along] = part.o === 'v' ? [p[0] - part.c, p[1]] : [p[1] - part.c, p[0]]
      if (along < part.s - tol || along > part.e + tol) continue
      // an outside wall is built inside the room; a wall between rooms is centred
      const inwards = offset * part.inward
      const hit = part.other ? Math.abs(offset) <= WALL_BAND / 2 + tol : inwards >= -tol && inwards <= WALL_BAND + tol
      if (!hit) continue
      const distance = Math.abs(offset)
      const mine = offset === 0 || Math.sign(offset) === part.inward ? 0 : 1
      if (!best || distance < best.distance - 1e-9 || (Math.abs(distance - best.distance) < 1e-9 && mine < best.mine)) {
        best = { distance, mine, part }
      }
    }
    if (best) return { kind: 'wall', part: best.part }
  }
  if (rooms) {
    const room = plan.rooms.find((r) => inside(box(r), p))
    if (room) return { kind: 'room', id: room.id }
    const parking = parkings(plan).find((r) => inside(box(r), p))
    if (parking) return { kind: 'parking', id: parking.id }
  }
  return null
}

// ---------- snapping ----------

// x and y lines worth snapping to: the edges of the other rooms and the plot
export function snapLines(plan, skip = []) {
  const xs = [0, plan.building.width]
  const ys = [0, plan.building.depth]
  for (const r of [...plan.rooms, ...parkings(plan)]) {
    if (skip.includes(r.id)) continue
    xs.push(r.x, r.x + r.width)
    ys.push(r.y, r.y + r.depth)
  }
  return { xs, ys }
}

export const toGrid = (v) => Math.round(v / GRID) * GRID

// the nearest line within tol, else the grid
export function snapValue(v, lines, tol) {
  let best = null
  for (const t of lines) {
    if (Math.abs(t - v) <= tol && (best === null || Math.abs(t - v) < Math.abs(best - v))) best = t
  }
  return best ?? toGrid(v)
}

// a shift that brings one of `edges` onto a line within tol, or null
function snapShift(edges, lines, tol) {
  let best = null
  for (const edge of edges) {
    for (const t of lines) {
      const d = t - edge
      if (Math.abs(d) <= tol && (best === null || Math.abs(d) < Math.abs(best))) best = d
    }
  }
  return best
}

export function snapPoint(plan, [x, y], tol) {
  const { xs, ys } = snapLines(plan)
  return [snapValue(x, xs, tol), snapValue(y, ys, tol)]
}

// ---------- the plot ----------

export function inPlot(plan, rect) {
  if (!plan.plot) return true
  const { width: W, depth: D } = plan.plot
  return rect[0] >= -EPS && rect[1] >= -EPS && rect[2] <= W + EPS && rect[3] <= D + EPS
}

// rooms and parking (other than `id`) that rect would overlap
export function clashes(plan, id, rect) {
  return [...plan.rooms, ...parkings(plan)].filter((r) => r.id !== id && rectsOverlap(box(r), rect))
}

// ---------- stretching a wall ----------

// Room edges that move together when the wall line through `along` is
// dragged: those on the line that overlap the grabbed one, and those that
// overlap them, so every room stays a rectangle. side 'low' is the room
// left of (below) the line.
export function stretchGroup(plan, o, c, along) {
  const edges = []
  for (const r of [...plan.rooms, ...parkings(plan)]) {
    const [lo, hi, a0, a1] = o === 'v' ? [r.x, r.x + r.width, r.y, r.y + r.depth] : [r.y, r.y + r.depth, r.x, r.x + r.width]
    if (Math.abs(hi - c) < EPS) edges.push({ id: r.id, side: 'low', a0, a1 })
    if (Math.abs(lo - c) < EPS) edges.push({ id: r.id, side: 'high', a0, a1 })
  }
  const group = edges.filter((e) => e.a0 - EPS <= along && along <= e.a1 + EPS)
  let grew = true
  while (grew) {
    grew = false
    for (const e of edges) {
      if (!group.includes(e) && group.some((g) => overlapLength(e.a0, e.a1, g.a0, g.a1) > EPS)) {
        group.push(e)
        grew = true
      }
    }
  }
  return group
}

// how far the line can go: every room keeps MIN_ROOM, growing rooms stop at
// the next room, and on a plot the line stays on it
export function stretchRange(plan, group, o, c) {
  const ids = new Set(group.map((e) => e.id))
  const extent = (r) => (o === 'v' ? [r.x, r.x + r.width, r.y, r.y + r.depth] : [r.y, r.y + r.depth, r.x, r.x + r.width])
  let lo = -Infinity
  let hi = Infinity
  for (const e of group) {
    const [p0, p1] = extent(findItem(plan, e.id))
    if (e.side === 'low') lo = Math.max(lo, p0 + MIN_ROOM)
    else hi = Math.min(hi, p1 - MIN_ROOM)
    for (const r of [...plan.rooms, ...parkings(plan)]) {
      if (ids.has(r.id)) continue
      const [q0, q1, b0, b1] = extent(r)
      if (overlapLength(e.a0, e.a1, b0, b1) <= EPS) continue
      if (e.side === 'low' && q0 >= c - EPS) hi = Math.min(hi, q0)
      if (e.side === 'high' && q1 <= c + EPS) lo = Math.max(lo, q1)
    }
  }
  if (plan.plot) {
    lo = Math.max(lo, 0)
    hi = Math.min(hi, o === 'v' ? plan.plot.width : plan.plot.depth)
  }
  return [lo, hi]
}

// the plan with the wall line moved from c to n: the rooms either side
// resized, and the doors and windows in the line moved with it
export function stretch(plan, group, o, c, n) {
  const byId = new Map(group.map((e) => [e.id, e]))
  const move = (r) => {
    const e = byId.get(r.id)
    if (!e) return r
    const [x0, y0, x1, y1] = box(r)
    if (o === 'v') return withBox(r, e.side === 'low' ? [x0, y0, n, y1] : [n, y0, x1, y1])
    return withBox(r, e.side === 'low' ? [x0, y0, x1, n] : [x0, n, x1, y1])
  }
  const inLine = (item) => onLine(item, o, c) && group.some((e) => item.start >= e.a0 - EPS && item.end <= e.a1 + EPS)
  return {
    ...plan,
    rooms: plan.rooms.map(move),
    open_spaces: (plan.open_spaces || []).map((s) => (s.type === 'parking' ? move(s) : s)),
    doors: plan.doors.map((d) => (inLine(d) ? { ...d, position: n } : d)),
    windows: plan.windows.map((w) => (inLine(w) ? { ...w, position: n } : w)),
  }
}

// ---------- moving and resizing rooms ----------

function shiftOpening(item, dx, dy) {
  return item.orientation === 'v'
    ? { ...item, position: item.position + dx, start: item.start + dy, end: item.end + dy }
    : { ...item, position: item.position + dy, start: item.start + dx, end: item.end + dx }
}

// a drag of (dx, dy) snapped: an edge onto another room's edge when one is
// close, else whole grid steps - and kept on the plot
export function snapMove(plan, id, dx, dy, tol) {
  const [x0, y0, x1, y1] = box(findItem(plan, id))
  const { xs, ys } = snapLines(plan, [id])
  const ax = snapShift([x0 + dx, x1 + dx], xs, tol)
  const ay = snapShift([y0 + dy, y1 + dy], ys, tol)
  let sx = ax !== null ? dx + ax : toGrid(dx)
  let sy = ay !== null ? dy + ay : toGrid(dy)
  if (plan.plot) {
    sx = clamp(sx, -x0, plan.plot.width - x1)
    sy = clamp(sy, -y0, plan.plot.depth - y1)
  }
  return [sx, sy]
}

// a room (or the parking) moved, with its windows and the doors into it
export function moveRoom(plan, id, dx, dy) {
  const next = updateItem(plan, id, (r) => ({ ...r, x: r.x + dx, y: r.y + dy }))
  return {
    ...next,
    doors: plan.doors.map((d) => (d.room === id || d.from === id ? shiftOpening(d, dx, dy) : d)),
    windows: plan.windows.map((w) => (w.room === id ? shiftOpening(w, dx, dy) : w)),
  }
}

// The rectangle a room gets when one of its handles (some of 'n', 's', 'e',
// 'w') is dragged to p: snapped, at least MIN_ROOM, on the plot, and stopped
// at the next room when one side moves.
export function resizeRect(plan, id, handle, p, tol) {
  const item = findItem(plan, id)
  const [ox0, oy0, ox1, oy1] = box(item)
  let [x0, y0, x1, y1] = [ox0, oy0, ox1, oy1]
  const { xs, ys } = snapLines(plan, [id])
  const W = plan.plot ? plan.plot.width : Infinity
  const D = plan.plot ? plan.plot.depth : Infinity
  const others = [...plan.rooms, ...parkings(plan)].filter((r) => r.id !== id).map(box)
  if (handle.includes('w')) {
    x0 = clamp(snapValue(p[0], xs, tol), plan.plot ? 0 : -Infinity, x1 - MIN_ROOM)
    for (const b of others) if (overlapLength(y0, y1, b[1], b[3]) > EPS && b[2] <= ox0 + EPS) x0 = Math.max(x0, b[2])
  }
  if (handle.includes('e')) {
    x1 = clamp(snapValue(p[0], xs, tol), x0 + MIN_ROOM, W)
    for (const b of others) if (overlapLength(y0, y1, b[1], b[3]) > EPS && b[0] >= ox1 - EPS) x1 = Math.min(x1, b[0])
  }
  if (handle.includes('s')) {
    y0 = clamp(snapValue(p[1], ys, tol), plan.plot ? 0 : -Infinity, y1 - MIN_ROOM)
    for (const b of others) if (overlapLength(x0, x1, b[0], b[2]) > EPS && b[3] <= oy0 + EPS) y0 = Math.max(y0, b[3])
  }
  if (handle.includes('n')) {
    y1 = clamp(snapValue(p[1], ys, tol), y0 + MIN_ROOM, D)
    for (const b of others) if (overlapLength(x0, x1, b[0], b[2]) > EPS && b[1] >= oy1 - EPS) y1 = Math.min(y1, b[1])
  }
  return [x0, y0, x1, y1]
}

// a room (or the parking) given a new rectangle; doors and windows in the
// edges that moved go with them
export function resizeRoom(plan, id, rect) {
  const old = box(findItem(plan, id))
  const moved = (item) => {
    if (item.room !== id && item.from !== id) return item
    const [o, c] = [item.orientation, item.position]
    if (o === 'v' && Math.abs(c - old[0]) < ON_LINE) return { ...item, position: rect[0] }
    if (o === 'v' && Math.abs(c - old[2]) < ON_LINE) return { ...item, position: rect[2] }
    if (o === 'h' && Math.abs(c - old[1]) < ON_LINE) return { ...item, position: rect[1] }
    if (o === 'h' && Math.abs(c - old[3]) < ON_LINE) return { ...item, position: rect[3] }
    return item
  }
  const next = updateItem(plan, id, (r) => withBox(r, rect))
  return { ...next, doors: plan.doors.map(moved), windows: plan.windows.map(moved) }
}

// ---------- adding and deleting rooms ----------

function uniqueId(plan, type) {
  const taken = new Set([...plan.rooms, ...(plan.open_spaces || [])].map((r) => r.id))
  let n = 1
  while (taken.has(`${type}_${n}`)) n += 1
  return `${type}_${n}`
}

export function defaultLabel(plan, type) {
  const taken = new Set(plan.rooms.map((r) => r.label))
  if (type === 'bedroom') {
    let n = plan.rooms.filter((r) => r.type === 'bedroom').length + 1
    while (taken.has(`Bedroom ${n}`)) n += 1
    return `Bedroom ${n}`
  }
  const base = BASE_LABEL[type] || 'Room'
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base} ${n}`)) n += 1
  return `${base} ${n}`
}

export function parkingLabel(cars) {
  return `Car Parking (${cars} car${cars > 1 ? 's' : ''})`
}

// what is left of rectangle b once `cut` is taken out: a rectangle, 'split'
// when cut runs through the middle, or null when it bites a corner
function remainder(b, cut) {
  const [x0, y0, x1, y1] = b
  const [cx0, cy0, cx1, cy1] = cut
  if (cx0 <= x0 + EPS && cx1 >= x1 - EPS) {
    const below = cy0 > y0 + EPS
    const above = cy1 < y1 - EPS
    if (below && above) return 'split'
    return below ? [x0, y0, x1, cy0] : [x0, cy1, x1, y1]
  }
  if (cy0 <= y0 + EPS && cy1 >= y1 - EPS) {
    const left = cx0 > x0 + EPS
    const right = cx1 < x1 - EPS
    if (left && right) return 'split'
    return left ? [x0, y0, cx0, y1] : [cx1, y0, x1, y1]
  }
  return null
}

function dropRefs(plan, id) {
  return {
    ...plan,
    doors: plan.doors.filter((d) => d.room !== id && d.from !== id),
    windows: plan.windows.filter((w) => w.room !== id),
  }
}

// A new room in `rect`: on open ground, or taking a strip off the end of
// rooms it overlaps, or the place of a room it covers. Returns { plan, id }
// or { error }.
export function addRoom(plan, type, rect) {
  const [x0, y0, x1, y1] = rect
  if (x1 - x0 < MIN_ROOM - EPS || y1 - y0 < MIN_ROOM - EPS) {
    return { error: `Make the ${type === 'parking' ? 'parking' : 'room'} at least 2'-11" (0.9 m) each way.` }
  }
  if (!inPlot(plan, rect)) return { error: 'Keep it inside the plot.' }
  const parking = parkings(plan).find((p) => rectsOverlap(box(p), rect))
  if (parking) return { error: 'The car parking is in the way - move or shrink it first.' }
  if (type === 'parking') {
    if (clashes(plan, null, rect).length) return { error: 'The car parking has to go on open ground.' }
    const id = uniqueId(plan, 'parking')
    const cars = x1 - x0 >= 5.5 - EPS ? 2 : 1
    const space = { id, type: 'parking', label: parkingLabel(cars), x: x0, y: y0, width: x1 - x0, depth: y1 - y0, cars }
    return { plan: { ...plan, open_spaces: [...(plan.open_spaces || []), space] }, id }
  }
  const rooms = []
  const removed = []
  for (const r of plan.rooms) {
    const b = box(r)
    if (!rectsOverlap(b, rect)) {
      rooms.push(r)
      continue
    }
    if (b[0] >= x0 - EPS && b[1] >= y0 - EPS && b[2] <= x1 + EPS && b[3] <= y1 + EPS) {
      removed.push(r.id) // covered: the new room takes its place
      continue
    }
    const piece = remainder(b, rect)
    if (piece === 'split') return { error: `That would cut ${r.label} in two. Draw the room across one end of it instead.` }
    if (piece === null) {
      return { error: `That would leave ${r.label} an odd shape. Draw the room across the full width or depth of one end of it, or on open ground.` }
    }
    if (piece[2] - piece[0] < MIN_ROOM - EPS || piece[3] - piece[1] < MIN_ROOM - EPS) {
      return { error: `That would leave ${r.label} too small. Make it cover the whole room or leave more of it.` }
    }
    rooms.push(withBox(r, piece))
  }
  const id = uniqueId(plan, type)
  const room = { id, type, label: defaultLabel(plan, type), x: x0, y: y0, width: x1 - x0, depth: y1 - y0, master: false }
  let next = { ...plan, rooms: [...rooms, room] }
  for (const gone of removed) next = dropRefs(next, gone)
  return { plan: next, id, removed }
}

export function deleteRoom(plan, id) {
  return dropRefs(
    { ...plan, rooms: plan.rooms.filter((r) => r.id !== id), open_spaces: (plan.open_spaces || []).filter((s) => s.id !== id) },
    id,
  )
}

function stockLabel(room) {
  const base = room.label.replace(/\s+\d+$/, '')
  return (STOCK_LABELS[room.type] || []).includes(base) || base === BASE_LABEL[room.type]
}

export function setRoomType(plan, id, type) {
  const room = plan.rooms.find((r) => r.id === id)
  if (!room || room.type === type) return plan
  const others = { ...plan, rooms: plan.rooms.filter((r) => r.id !== id) }
  const label = stockLabel(room) ? defaultLabel(others, type) : room.label
  let next = updateItem(plan, id, (r) => ({ ...r, type, label, master: type === 'bedroom' && Boolean(r.master) }))
  if (RAILED.includes(type)) next = { ...next, windows: next.windows.filter((w) => w.room !== id) }
  return next
}

export function updateRoom(plan, id, changes) {
  return updateItem(plan, id, (r) => ({ ...r, ...changes }))
}

// one master bedroom at most
export function setMaster(plan, id, on) {
  return { ...plan, rooms: plan.rooms.map((r) => (r.id === id ? { ...r, master: on } : on && r.master ? { ...r, master: false } : r)) }
}

// a room (or the parking) made width x depth, growing from whichever of its
// corners keeps it clear of the rooms around it and on the plot
export function fitSize(plan, id, width, depth) {
  if (width < MIN_ROOM - EPS || depth < MIN_ROOM - EPS) return { error: `Rooms are at least 2'-11" (0.9 m) each way.` }
  const [x0, y0, x1, y1] = box(findItem(plan, id))
  for (const [x, y] of [[x0, y0], [x1 - width, y0], [x0, y1 - depth], [x1 - width, y1 - depth]]) {
    const rect = [x, y, x + width, y + depth]
    if (inPlot(plan, rect) && !clashes(plan, id, rect).length) return { rect }
  }
  const blocking = clashes(plan, id, [x0, y0, x0 + width, y0 + depth])[0]
  return {
    error: blocking
      ? `${blocking.label} is in the way. Drag the wall between them instead - the space is shared out.`
      : 'That would run off the plot.',
  }
}

// ---------- doors, windows and openings ----------

let counter = 0
export function newId(prefix) {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}${counter}`
}

// doors and windows from a generated plan have no ids yet
export function withIds(plan) {
  let d = 0
  let w = 0
  return {
    ...plan,
    doors: (plan.doors || []).map((door) => (door.id ? door : { ...door, id: `d${(d += 1)}` })),
    windows: (plan.windows || []).map((win) => (win.id ? win : { ...win, id: `w${(w += 1)}` })),
  }
}

// whether an opening would run into another door or window in the same wall
export function collides(plan, item) {
  return [...plan.doors, ...plan.windows].some(
    (other) =>
      other.id !== item.id &&
      onLine(other, item.orientation, item.position) &&
      overlapLength(other.start, other.end, item.start, item.end) > -0.05,
  )
}

// [start, end] of an opening `width` wide centred on `along`, kept `corner`
// clear of the ends of the stretch of wall - or null if the wall is too short
function fitAlong(part, along, width, minimum, corner = CORNER) {
  const lo = part.s + corner
  const hi = part.e - corner
  const w = Math.min(width, hi - lo)
  if (w < minimum - EPS) return null
  const start = clamp(along - w / 2, lo, hi - w)
  return [start, start + w]
}

// A door in a stretch of wall, centred where the pointer is. It opens into
// the room on the pointer's side; on an outside wall it is the way in from
// outside (the main door, into a living room). style 'opening' makes an
// arch with no door - or, in a sit-out's railing, the steps.
export function placeDoor(plan, part, along, { style = 'door', width } = {}) {
  const room = plan.rooms.find((r) => r.id === part.room)
  const outside = !part.other
  const railed = RAILED.includes(room.type)
  const opening = style === 'opening' || (outside && railed)
  const type = opening ? 'opening' : outside && room.type === 'living' ? 'entrance' : 'door'
  const wanted = width ?? (opening ? ARCH_WIDTH : DOOR_WIDTH[type === 'entrance' ? 'entrance' : room.type] ?? 0.9)
  const span = fitAlong(part, along, wanted, 0.6, opening ? 0.1 : CORNER)
  if (!span) return { error: 'This stretch of wall is too short for a door.' }
  const door = {
    id: newId('d'),
    type,
    room: room.id,
    from: part.other || 'outside',
    orientation: part.o,
    position: part.c,
    start: span[0],
    end: span[1],
    hinge_at_start: along - part.s <= part.e - along,
  }
  if (collides(plan, door)) return { ...door, error: 'There is a door or window there already.' }
  return door
}

// A window in a stretch of the room's wall, centred where the pointer is.
export function placeWindow(plan, part, along, { width } = {}) {
  const room = plan.rooms.find((r) => r.id === part.room)
  if (RAILED.includes(room.type)) {
    return { error: `A ${room.type === 'balcony' ? 'balcony' : 'sit-out'} is open to the air - it takes no windows.` }
  }
  const span = fitAlong(part, along, width ?? WINDOW_WIDTH[room.type] ?? 1.2, 0.3)
  if (!span) return { error: 'This stretch of wall is too short for a window.' }
  const win = { id: newId('w'), room: room.id, orientation: part.o, position: part.c, start: span[0], end: span[1] }
  if (collides(plan, win)) return { ...win, error: 'There is a door or window there already.' }
  return win
}

export function addDoor(plan, door) {
  return { ...plan, doors: [...plan.doors, door] }
}

export function addWindow(plan, win) {
  return { ...plan, windows: [...plan.windows, win] }
}

export function deleteOpening(plan, kind, id) {
  const key = kind === 'window' ? 'windows' : 'doors'
  return { ...plan, [key]: plan[key].filter((item) => item.id !== id) }
}

export function updateOpening(plan, kind, id, changes) {
  const key = kind === 'window' ? 'windows' : 'doors'
  return { ...plan, [key]: plan[key].map((item) => (item.id === id ? { ...item, ...changes } : item)) }
}

// a door or window made `width` wide about its middle, within its wall
export function resizeOpening(plan, kind, id, width) {
  const key = kind === 'window' ? 'windows' : 'doors'
  const item = plan[key].find((i) => i.id === id)
  const part = partOf(plan, item)
  if (!part) return { error: 'This one is not in a wall any more.' }
  const corner = kind === 'door' && item.type === 'opening' ? 0 : CORNER
  const span = fitAlong(part, (item.start + item.end) / 2, width, kind === 'window' ? 0.3 : 0.6, corner)
  if (!span) return { error: 'The wall is too short for that.' }
  const next = { ...item, start: span[0], end: span[1] }
  if (collides(plan, next)) return { error: 'That would run into another door or window.' }
  return { plan: updateOpening(plan, kind, id, { start: next.start, end: next.end }) }
}

// a door or window slid along its wall by `delta`, stopping at the ends
export function slideOpening(plan, kind, id, delta) {
  const key = kind === 'window' ? 'windows' : 'doors'
  const item = plan[key].find((i) => i.id === id)
  const part = partOf(plan, item)
  if (!part) return plan
  const width = item.end - item.start
  const corner = kind === 'door' && item.type === 'opening' ? 0 : Math.min(CORNER, (part.e - part.s - width) / 2)
  const lo = part.s + Math.max(corner, 0)
  const hi = part.e - Math.max(corner, 0)
  const start = clamp(toGrid(item.start + delta - part.s) + part.s, lo, Math.max(lo, hi - width))
  return updateOpening(plan, kind, id, { start, end: start + width })
}

// take a wall between two rooms down: one opening along all of it, in place
// of the doors and windows that were in it
export function removeWall(plan, part) {
  if (!part.other) return { error: 'Only a wall between two rooms can come down. Use the door tool for a way out.' }
  const inStretch = (item) => onLine(item, part.o, part.c) && item.start >= part.s - EPS && item.end <= part.e + EPS
  const opening = {
    id: newId('d'),
    type: 'opening',
    room: part.room,
    from: part.other,
    orientation: part.o,
    position: part.c,
    start: part.s,
    end: part.e,
  }
  return {
    plan: {
      ...plan,
      doors: [...plan.doors.filter((d) => !inStretch(d)), opening],
      windows: plan.windows.filter((w) => !inStretch(w)),
    },
  }
}

// ---------- lengths ----------

// "12'6"", "12' 6", "12'-6"", "12-6", "12 ft", "3.6 m", "3600 mm", or a bare
// number in the given unit -> metres (null if it can't be read)
export function parseLength(text, unit = 'ft') {
  const s = String(text ?? '').trim().toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"')
  if (!s) return null
  const num = '(\\d+(?:\\.\\d+)?|\\.\\d+)'
  let m = s.match(new RegExp(`^${num}\\s*(?:'|ft|feet|foot)\\s*-?\\s*(?:${num}\\s*(?:"|in|inch|inches)?)?$`))
  if (m) return (Number(m[1]) * 12 + Number(m[2] || 0)) * IN
  m = s.match(new RegExp(`^${num}\\s*(?:"|in|inch|inches)$`))
  if (m) return Number(m[1]) * IN
  m = s.match(new RegExp(`^${num}\\s*mm$`))
  if (m) return Number(m[1]) / 1000
  m = s.match(new RegExp(`^${num}\\s*(?:m|metres?|meters?)$`))
  if (m) return Number(m[1])
  m = s.match(/^(\d+)-(\d+(?:\.\d+)?)$/)
  if (m) return (Number(m[1]) * 12 + Number(m[2])) * IN
  m = s.match(new RegExp(`^${num}$`))
  if (m) return unit === 'm' ? Number(m[1]) : Number(m[1]) * 12 * IN
  return null
}

// ---------- what is sent to the server ----------

// the plan as the user left it - all the server needs to redraw it
export function toSpec(plan) {
  return {
    plot: plan.plot || null,
    building: { width: plan.building.width, depth: plan.building.depth },
    rooms: plan.rooms.map(({ id, type, label, x, y, width, depth, master, model_index: modelIndex }) => ({
      id, type, label, x, y, width, depth, master: Boolean(master), model_index: modelIndex ?? null,
    })),
    open_spaces: parkings(plan).map(({ id, type, x, y, width, depth, cars }) => ({ id, type, x, y, width, depth, cars })),
    doors: plan.doors.map(({ id, type, room, from, orientation, position, start, end, hinge_at_start: hinge }) => ({
      id, type, room, from, orientation, position, start, end, hinge_at_start: hinge !== false,
    })),
    windows: plan.windows.map(({ id, room, orientation, position, start, end }) => ({ id, room, orientation, position, start, end })),
    metrics: { plinth_asked: plan.metrics?.plinth_asked ?? null },
    cost: plan.cost ? { quality: plan.cost.quality } : undefined,
  }
}
