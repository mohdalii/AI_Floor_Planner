// Furniture and landscaping for the 3D model, worked out on the plan: every
// piece is a rectangle in plan coordinates (metres, y away from the road)
// with the direction its front faces. Pieces stand against walls, keep
// clear of door swings and of the way through every door, and tall ones
// (wardrobes, shelves, the fridge) keep off windows.

const EPS = 1e-6
const SIDES = ['s', 'n', 'w', 'e']
const OPPOSITE = { s: 'n', n: 's', w: 'e', e: 'w' }
// a piece against a wall faces into the room
const FACING = { s: 'n', n: 's', w: 'e', e: 'w' }

const overlaps = (a, b, gap = 0.01) =>
  Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > gap && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > gap
const within = (a, b) => a[0] >= b[0] - EPS && a[1] >= b[1] - EPS && a[2] <= b[2] + EPS && a[3] <= b[3] + EPS
const horizontal = (side) => side === 's' || side === 'n'
const span = (clear, side) => (horizontal(side) ? [clear[0], clear[2]] : [clear[1], clear[3]])
const reach = (clear, side) => (horizontal(side) ? clear[3] - clear[1] : clear[2] - clear[0])
const extent = (rect, side) => (horizontal(side) ? [rect[0], rect[2]] : [rect[1], rect[3]])

// a strip of the room along one side: a..b along the wall, `depth` into the room
function strip([x0, y0, x1, y1], side, a, b, depth) {
  if (side === 's') return [a, y0, b, y0 + depth]
  if (side === 'n') return [a, y1 - depth, b, y1]
  if (side === 'w') return [x0, a, x0 + depth, b]
  return [x1 - depth, a, x1, b]
}

// the space just in front of a piece standing against `side`
function frontOf(rect, side, depth) {
  const [x0, y0, x1, y1] = rect
  if (side === 's') return [x0, y1, x1, y1 + depth]
  if (side === 'n') return [x0, y0 - depth, x1, y0]
  if (side === 'w') return [x1, y0, x1 + depth, y1]
  return [x0 - depth, y0, x0, y1]
}

function context(plan, room) {
  const clear = room.clear || [room.x, room.y, room.x + room.width, room.y + room.depth]
  const edges = { w: room.x, e: room.x + room.width, s: room.y, n: room.y + room.depth }
  const sideOf = (item) => {
    for (const side of SIDES) {
      if (horizontal(side) === (item.orientation === 'h') && Math.abs(item.position - edges[side]) < 0.02) return side
    }
    return null
  }
  const blocks = [] // door swings and the way through each door
  const openings = { s: [], n: [], w: [], e: [] }
  let entry = null
  for (const d of plan.doors || []) {
    if (d.room !== room.id && d.from !== room.id) continue
    const side = sideOf(d)
    if (!side) continue
    const swingsIn = d.room === room.id && d.type !== 'opening'
    const depth = swingsIn ? d.end - d.start + 0.15 : 0.85
    blocks.push(strip(clear, side, d.start - 0.12, d.end + 0.12, depth))
    openings[side].push([d.start, d.end, 'door'])
    if (d.room === room.id && (!entry || d.type === 'entrance')) entry = { side, at: (d.start + d.end) / 2 }
  }
  for (const w of plan.windows || []) {
    if (w.room !== room.id) continue
    const side = sideOf(w)
    if (side) openings[side].push([w.start, w.end, 'window'])
  }
  if (!entry) {
    const side = SIDES.find((s) => openings[s].some((o) => o[2] === 'door'))
    if (side) entry = { side, at: (openings[side][0][0] + openings[side][0][1]) / 2 }
  }
  return { plan, room, clear, blocks, openings, entry, items: [] }
}

const hasDoor = (ctx, side) => ctx.openings[side].some((o) => o[2] === 'door')
const hasWindow = (ctx, side) => ctx.openings[side].some((o) => o[2] === 'window')

function windowBehind(ctx, side, a, b) {
  return ctx.openings[side].some(([s, e, kind]) => kind === 'window' && Math.min(b, e) - Math.max(a, s) > 0.01)
}

function fits(ctx, rect, { tall = false, side = null } = {}) {
  if (!within(rect, ctx.clear)) return false
  if (ctx.blocks.some((b) => overlaps(rect, b))) return false
  if (ctx.items.some((item) => !item.flat && overlaps(rect, item.rect))) return false
  if (tall && side && windowBehind(ctx, side, ...extent(rect, side))) return false
  return true
}

// a piece w (along the wall) x d (into the room) against `side`, as near
// `at` (0 = one end of the wall, 1 = the other) as it fits; `front` is
// floor kept free in front of it
function against(ctx, side, w, d, { at = 0.5, tall = false, front = 0 } = {}) {
  const [lo, hi] = span(ctx.clear, side)
  if (hi - lo < w - EPS || reach(ctx.clear, side) < d + front - EPS) return null
  const want = lo + w / 2 + (hi - lo - w) * at
  const steps = Math.ceil((hi - lo) / 0.05) + 1
  for (let k = 0; k <= steps; k += 1) {
    for (const sign of k ? [1, -1] : [1]) {
      const c = want + sign * k * 0.05
      if (c - w / 2 < lo - EPS || c + w / 2 > hi + EPS) continue
      const rect = strip(ctx.clear, side, c - w / 2, c + w / 2, d)
      if (!fits(ctx, rect, { tall, side })) continue
      if (front) {
        const ahead = frontOf(rect, side, front)
        if (!within(ahead, ctx.clear) || ctx.items.some((item) => !item.flat && overlaps(ahead, item.rect))) continue
      }
      return rect
    }
  }
  return null
}

function put(ctx, kind, rect, facing, extra = {}) {
  const item = { kind, room: ctx.room.id, rect, facing, ...extra }
  ctx.items.push(item)
  return item
}

// sides best for something that wants a wall to itself: no door, then the
// one facing the way in, no window, longer
function quietSides(ctx) {
  const score = (side) => {
    const [a, b] = span(ctx.clear, side)
    return (hasDoor(ctx, side) ? 0 : 4) + (ctx.entry && side === OPPOSITE[ctx.entry.side] ? 2 : 0)
      + (hasWindow(ctx, side) ? 0 : 1) + (b - a) * 0.1
  }
  return [...SIDES].sort((p, q) => score(q) - score(p))
}

// stretches along a wall free for a piece `depth` deep
function freeRuns(ctx, side, depth) {
  const [lo, hi] = span(ctx.clear, side)
  const band = strip(ctx.clear, side, lo, hi, depth)
  const taken = [...ctx.blocks, ...ctx.items.filter((i) => !i.flat).map((i) => i.rect)]
    .filter((r) => overlaps(r, band))
    .map((r) => extent(r, side))
    .sort((a, b) => a[0] - b[0])
  const runs = []
  let cursor = lo
  for (const [a, b] of taken) {
    if (a > cursor + EPS) runs.push([cursor, a])
    cursor = Math.max(cursor, b)
  }
  if (hi > cursor + EPS) runs.push([cursor, hi])
  return runs.sort((p, q) => q[1] - q[0] - (p[1] - p[0]))
}

// ---------- rooms ----------

function bedroom(ctx) {
  const [x0, y0, x1, y1] = ctx.clear
  const short = Math.min(x1 - x0, y1 - y0)
  const master = Boolean(ctx.room.master)
  const sizes = master ? [[short >= 3.4 ? 1.8 : 1.6, 2.0], [1.5, 2.0], [1.35, 1.95]] : [[short >= 3.1 ? 1.5 : 1.35, 2.0], [1.2, 1.95], [0.95, 1.95]]
  let bed = null
  let side = null
  for (const [w, d] of sizes) {
    for (const s of quietSides(ctx)) {
      const rect = against(ctx, s, w, d, { front: 0.55 })
      if (rect) {
        bed = put(ctx, 'bed', rect, FACING[s], { double: w >= 1.35, master })
        side = s
        break
      }
    }
    if (bed) break
  }
  if (bed) {
    const [a, b] = extent(bed.rect, side)
    for (const [s0, s1] of [[a - 0.5, a - 0.04], [b + 0.04, b + 0.5]]) {
      const rect = strip(ctx.clear, side, s0, s1, 0.42)
      if (fits(ctx, rect)) put(ctx, 'bedside', rect, FACING[side])
    }
  }
  wardrobe: for (const length of [2.4, 2.1, 1.8, 1.5, 1.2, 0.9]) {
    for (const s of quietSides(ctx)) {
      if (s === side) continue
      const rect = against(ctx, s, length, 0.6, { tall: true, at: 0.9, front: 0.55 })
      if (rect) {
        put(ctx, 'wardrobe', rect, FACING[s])
        break wardrobe
      }
    }
  }
  if (master && (x1 - x0) * (y1 - y0) > 15) {
    for (const s of quietSides(ctx)) {
      const rect = against(ctx, s, 1.1, 0.5, { at: 0.1, front: 0.7 })
      if (rect) {
        put(ctx, 'dresser', rect, FACING[s])
        break
      }
    }
  }
}

// the first of a few positions near `mid` where make(position) fits
function nearMid(ctx, make, mid, offsets = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6]) {
  for (const t of offsets) {
    const rect = make(mid + t)
    if (fits(ctx, rect)) return rect
  }
  return null
}

// a sofa against a wall with a coffee table in front of it, and the TV on
// the wall opposite - or, where there is no wall for it, two armchairs
// facing the sofa across the table
function lounge(ctx, at = 0.5) {
  for (const side of quietSides(ctx)) {
    for (const width of [2.3, 2.0, 1.7]) {
      const rect = against(ctx, side, width, 0.9, { at, front: 1.7 })
      if (!rect) continue
      put(ctx, 'sofa', rect, FACING[side])
      const [a, b] = extent(rect, side)
      const mid = (a + b) / 2
      const opposite = OPPOSITE[side]
      const ahead = (depth) => frontOf(rect, side, depth)
      const table = nearMid(ctx, (c) => strip(ahead(1.05), opposite, c - 0.55, c + 0.55, 0.55), mid)
      if (table) put(ctx, 'coffee', table, FACING[side])
      let tv = null
      if (reach(ctx.clear, side) <= 4.8) {
        const length = Math.min(1.8, b - a)
        tv = nearMid(ctx, (c) => strip(ctx.clear, opposite, c - length / 2, c + length / 2, 0.42), mid)
        if (tv) put(ctx, 'tv', tv, FACING[opposite])
      }
      if (!tv) {
        for (const [s0, s1] of [[mid - 0.95, mid - 0.15], [mid + 0.15, mid + 0.95]]) {
          const chair = strip(ahead(2.2), opposite, s0, s1, 0.8)
          if (fits(ctx, chair)) put(ctx, 'armchair', chair, FACING[opposite])
        }
      }
      const rug = strip(ahead(2.0), opposite, mid - 1.25, mid + 1.25, 1.85)
      if (within(rug, ctx.clear)) put(ctx, 'rug', rug, FACING[side], { flat: true })
      // an armchair at the end of the sofa, turned towards the table
      for (const [s0, s1] of [[b + 0.25, b + 1.05], [a - 1.05, a - 0.25]]) {
        const chair = strip(ahead(1.35), opposite, s0, s1, 0.8)
        if (fits(ctx, chair)) {
          put(ctx, 'armchair', chair, s1 < a ? (horizontal(side) ? 'e' : 'n') : horizontal(side) ? 'w' : 's')
          break
        }
      }
      return
    }
  }
}

// a dining table with its chairs in the free part of the room, either way
// round - nearest `toward` (a point) when given
function diningSet(ctx, toward = null) {
  const [x0, y0, x1, y1] = ctx.clear
  const long = x1 - x0 >= y1 - y0
  for (const [length, breadth, seats] of [[1.8, 0.9, 6], [1.4, 0.85, 4], [1.0, 0.8, 4]]) {
    let best = null
    for (const alongX of [long, !long]) {
      const [w, d] = alongX ? [length, breadth + 1.2] : [breadth + 1.2, length]
      for (let x = x0 + 0.2; x + w <= x1 - 0.2 + EPS; x += 0.1) {
        for (let y = y0 + 0.2; y + d <= y1 - 0.2 + EPS; y += 0.1) {
          const rect = [x, y, x + w, y + d]
          const roomy = [x - 0.25, y - 0.25, x + w + 0.25, y + d + 0.25]
          if (!fits(ctx, rect) || ctx.items.some((i) => !i.flat && overlaps(roomy, i.rect))) continue
          const cx = x + w / 2
          const cy = y + d / 2
          const goal = toward || [(x0 + x1) / 2, (y0 + y1) / 2]
          const score = Math.hypot(cx - goal[0], cy - goal[1]) + (alongX === long ? 0 : 0.4)
          if (!best || score < best.score) best = { rect, score, alongX }
        }
      }
    }
    if (best) return put(ctx, 'dining', best.rect, best.alongX ? 'n' : 'e', { seats, alongX: best.alongX })
  }
  return null
}

function living(ctx) {
  const separate = ctx.plan.rooms.some((r) => r.type === 'dining')
  const kitchen = ctx.plan.rooms.find((r) => r.type === 'kitchen')
  const toward = kitchen ? [kitchen.x + kitchen.width / 2, kitchen.y + kitchen.depth / 2] : null
  if (separate || ctx.room.type !== 'living') {
    lounge(ctx)
    return
  }
  // living / dining: the lounge at the end away from the kitchen
  let at = 0.5
  if (toward) {
    const [x0, y0, x1, y1] = ctx.clear
    at = x1 - x0 >= y1 - y0 ? (toward[0] > (x0 + x1) / 2 ? 0.1 : 0.9) : toward[1] > (y0 + y1) / 2 ? 0.1 : 0.9
  }
  lounge(ctx, at)
  diningSet(ctx, toward)
}

function dining(ctx) {
  diningSet(ctx)
  for (const side of quietSides(ctx)) {
    const rect = against(ctx, side, 1.4, 0.45, { front: 0.8 })
    if (rect) {
      put(ctx, 'sideboard', rect, FACING[side])
      break
    }
  }
}

function kitchen(ctx) {
  const sides = [...SIDES].sort((p, q) => {
    const [a, b] = span(ctx.clear, p)
    const [c, d] = span(ctx.clear, q)
    return d - c - (b - a)
  })
  const runs = []
  for (const side of sides) {
    if (runs.length === 2) break
    if (runs.length === 1 && (horizontal(side) === horizontal(runs[0].side))) continue // the second run turns the corner
    const free = freeRuns(ctx, side, 0.6).find(([a, b]) => b - a >= (runs.length ? 0.9 : 1.2))
    if (!free) continue
    const [a, b] = free
    const rect = strip(ctx.clear, side, a, Math.min(b, a + 3.6), 0.6)
    if (!fits(ctx, rect)) continue
    // the sink under a window when the run has one
    const win = ctx.openings[side].find(([s, e, kind]) => kind === 'window' && s >= a - 0.2 && e <= b + 0.2)
    const [r0, r1] = extent(rect, side)
    const sink = win ? (win[0] + win[1]) / 2 : r0 + (r1 - r0) * 0.3
    const hob = runs.length === 0 ? (sink - r0 > r1 - sink ? r0 + 0.45 : r1 - 0.45) : null
    runs.push(put(ctx, 'counter', rect, FACING[side], { side, sink: runs.length ? null : sink, hob, window: Boolean(win) }))
  }
  for (const run of runs) {
    if (!hasWindow(ctx, run.side) || !windowBehind(ctx, run.side, ...extent(run.rect, run.side))) {
      put(ctx, 'upper', strip(ctx.clear, run.side, ...extent(run.rect, run.side), 0.35), run.facing, { flat: true })
    }
  }
  for (const side of quietSides(ctx)) {
    const rect = against(ctx, side, 0.7, 0.7, { tall: true, at: 1, front: 0.6 })
    if (rect) {
      put(ctx, 'fridge', rect, FACING[side])
      break
    }
  }
}

function bathroom(ctx) {
  const [x0, y0, x1, y1] = ctx.clear
  const door = ctx.blocks[0]
  const doorAt = door ? [(door[0] + door[2]) / 2, (door[1] + door[3]) / 2] : [x0, y0]
  if (x1 - x0 >= 1.45 && y1 - y0 >= 1.55) {
    const size = Math.min(0.9, (x1 - x0) / 2, (y1 - y0) / 2)
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].sort(
      (p, q) => Math.hypot(q[0] - doorAt[0], q[1] - doorAt[1]) - Math.hypot(p[0] - doorAt[0], p[1] - doorAt[1]),
    )
    for (const [cx, cy] of corners) {
      const rect = [cx === x0 ? x0 : x1 - size, cy === y0 ? y0 : y1 - size, cx === x0 ? x0 + size : x1, cy === y0 ? y0 + size : y1]
      if (fits(ctx, rect)) {
        put(ctx, 'shower', rect, cy === y0 ? 'n' : 's', { corner: [cx === x0 ? -1 : 1, cy === y0 ? -1 : 1] })
        break
      }
    }
  }
  for (const side of quietSides(ctx)) {
    const rect = against(ctx, side, 0.42, 0.7, { at: 0.5, front: 0.45 })
    if (rect) {
      put(ctx, 'wc', rect, FACING[side])
      break
    }
  }
  for (const side of SIDES) {
    const rect = against(ctx, side, 0.6, 0.45, { at: 0.2, front: 0.5 })
    if (rect) {
      put(ctx, 'basin', rect, FACING[side])
      break
    }
  }
}

function storage(ctx) {
  let placed = 0
  for (const side of quietSides(ctx)) {
    const run = freeRuns(ctx, side, 0.4)[0]
    if (!run || run[1] - run[0] < 0.6) continue
    const rect = strip(ctx.clear, side, run[0], Math.min(run[1], run[0] + 2.4), 0.4)
    if (fits(ctx, rect, { tall: true, side })) {
      put(ctx, 'shelves', rect, FACING[side])
      placed += 1
    }
    if (placed === 2) break
  }
}

function plants(ctx, count) {
  const [x0, y0, x1, y1] = ctx.clear
  const s = 0.42
  for (const [cx, cy] of [[x0, y1], [x1, y1], [x0, y0], [x1, y0]]) {
    if (count <= 0) break
    const rect = [cx === x0 ? x0 : x1 - s, cy === y0 ? y0 : y1 - s, cx === x0 ? x0 + s : x1, cy === y0 ? y0 + s : y1]
    if (fits(ctx, rect)) {
      put(ctx, 'plant', rect, 'n')
      count -= 1
    }
  }
}

function balcony(ctx) {
  const [x0, y0, x1, y1] = ctx.clear
  if (Math.min(x1 - x0, y1 - y0) >= 1.15) {
    for (const side of quietSides(ctx)) {
      const rect = against(ctx, side, 1.5, 0.75, { at: 0.5 })
      if (rect) {
        put(ctx, 'bistro', rect, FACING[side])
        break
      }
    }
  }
  plants(ctx, 2)
}

function sitout(ctx) {
  for (const side of quietSides(ctx)) {
    const rect = against(ctx, side, 1.6, 0.6, { at: 0.5, front: 0.5 })
    if (rect) {
      put(ctx, 'swing', rect, FACING[side])
      break
    }
  }
  plants(ctx, 2)
}

function study(ctx) {
  const lit = SIDES.filter((s) => hasWindow(ctx, s))
  for (const side of [...lit, ...quietSides(ctx)]) {
    const rect = against(ctx, side, 1.2, 0.6, { front: 0.8 })
    if (rect) {
      put(ctx, 'desk', rect, FACING[side])
      break
    }
  }
  for (const side of quietSides(ctx)) {
    const rect = against(ctx, side, 0.9, 0.35, { tall: true, at: 0.9, front: 0.5 })
    if (rect) {
      put(ctx, 'bookshelf', rect, FACING[side])
      break
    }
  }
}

const RECIPES = {
  bedroom,
  living,
  family: living,
  dining,
  kitchen,
  bathroom,
  storage,
  balcony,
  sitout,
  other: study,
}

// every piece of furniture in the plan
export function furnish(plan) {
  const items = []
  for (const room of plan.rooms || []) {
    const recipe = RECIPES[room.type]
    if (!recipe) continue
    const ctx = context(plan, room)
    recipe(ctx)
    items.push(...ctx.items)
  }
  for (const parking of (plan.open_spaces || []).filter((o) => o.type === 'parking')) {
    const cars = Math.max(parking.cars || 1, 1)
    const lengthwise = parking.depth >= 4.6
    for (let k = 0; k < cars; k += 1) {
      if (lengthwise) {
        const cx = parking.x + (parking.width * (k + 0.5)) / cars
        const cy = parking.y + Math.min(parking.depth, 5.4) / 2
        items.push({ kind: 'car', room: parking.id, rect: [cx - 0.9, cy - 2.2, cx + 0.9, cy + 2.2], facing: 's', variant: k })
      } else {
        const cy = parking.y + (parking.depth * (k + 0.5)) / cars
        const cx = parking.x + parking.width / 2
        items.push({ kind: 'car', room: parking.id, rect: [cx - 2.2, cy - 0.9, cx + 2.2, cy + 0.9], facing: 'w', variant: k })
      }
    }
  }
  return items
}

// ---------- the site ----------

// the way in from the road: the steps into the sit-out, else the main door
export function wayIn(plan) {
  const doors = plan.doors || []
  const types = Object.fromEntries((plan.rooms || []).map((r) => [r.id, r.type]))
  const outside = doors.filter((d) => d.from === 'outside')
  return (
    outside.find((d) => types[d.room] === 'sitout') ||
    outside.find((d) => d.type === 'entrance') ||
    doors.find((d) => d.type === 'entrance') ||
    outside[0] ||
    null
  )
}

// Paths, gates, trees and shrubs: a paved path from the gate on the road to
// the way in, a gate in front of the parking, trees in the larger pieces of
// open ground and shrubs along the boundary.
export function landscape(plan) {
  const W = plan.building.width
  const D = plan.building.depth
  const open = (plan.open_spaces || []).filter((o) => o.type === 'open')
  const parking = (plan.open_spaces || []).filter((o) => o.type === 'parking')
  const door = wayIn(plan)
  const out = { path: null, gates: [], trees: [], shrubs: [] }
  if (door && door.orientation === 'h' && door.from === 'outside') {
    const x = (door.start + door.end) / 2
    out.path = [x - 0.6, 0, x + 0.6, door.position]
    out.gates.push({ start: x - 0.75, end: x + 0.75, kind: 'gate' })
  }
  for (const p of parking) {
    if (p.y < 0.01) out.gates.push({ start: p.x + 0.15, end: p.x + p.width - 0.15, kind: 'drive' })
  }
  const keepClear = [...(out.path ? [[out.path[0] - 0.9, out.path[1], out.path[2] + 0.9, out.path[3]]] : []),
    ...parking.map((p) => [p.x, p.y, p.x + p.width, p.y + p.depth])]
  const blocked = (x, y, r) => keepClear.some((b) => x + r > b[0] && x - r < b[2] && y + r > b[1] && y - r < b[3])
  // trees stand in the corners of the plot, out of the way of the house
  const corners = [[0, 0], [W, 0], [0, D], [W, D]]
  const fromCorner = ([x, y]) => Math.min(...corners.map(([cx, cy]) => Math.hypot(x - cx, y - cy)))
  for (const o of [...open].sort((a, b) => b.width * b.depth - a.width * a.depth)) {
    if (out.trees.length >= 4 || Math.min(o.width, o.depth) < 2.2) continue
    const r = Math.min(1.0, Math.min(o.width, o.depth) / 2 - 0.15)
    const spots = [[o.x + r + 0.1, o.y + o.depth - r - 0.1], [o.x + o.width - r - 0.1, o.y + o.depth - r - 0.1],
      [o.x + r + 0.1, o.y + r + 0.1], [o.x + o.width - r - 0.1, o.y + r + 0.1]].sort((p, q) => fromCorner(p) - fromCorner(q))
    let placed = 0
    for (const [x, y] of spots) {
      if (placed >= 1 || blocked(x, y, r) || fromCorner([x, y]) > r * 2.5) continue
      if (out.trees.some(([tx, ty, tr]) => Math.hypot(tx - x, ty - y) < tr + r + 0.4)) continue
      out.trees.push([x, y, r])
      placed += 1
    }
  }
  // shrubs along the plot's side and back walls, inside open ground
  for (const o of open) {
    const edges = []
    if (o.x < 0.01) edges.push(['v', o.x + 0.35, o.y, o.y + o.depth])
    if (o.x + o.width > W - 0.01) edges.push(['v', o.x + o.width - 0.35, o.y, o.y + o.depth])
    if (o.y + o.depth > D - 0.01) edges.push(['h', o.y + o.depth - 0.35, o.x, o.x + o.width])
    for (const [orientation, c, s, e] of edges) {
      for (let t = s + 0.6; t <= e - 0.6 && out.shrubs.length < 80; t += 0.9) {
        const [x, y] = orientation === 'v' ? [c, t] : [t, c]
        if (!blocked(x, y, 0.35) && !out.trees.some(([tx, ty, tr]) => Math.hypot(tx - x, ty - y) < tr + 0.3)) out.shrubs.push([x, y])
      }
    }
  }
  return out
}
