import * as THREE from 'three'
import { edgeParts } from '../editor/editing'
import { furnish, landscape } from './furnish'
import { FURNITURE, materials, tree } from './models'
import { textures } from './textures'

// The house in 3D, built straight from the plan's own geometry: the walls
// the planner drew (with the gaps it cut for doors and windows), raised on
// a plinth, with floors, lintels, window frames and glass, door leaves,
// railings, steps, furniture, and the plot around it - lawn, front path,
// parking, compound wall, trees and the road.
//
// Plan (x, y) with y away from the road becomes world (x, height, -y):
// the road side faces +z.

export const PLINTH = 0.45 // m the floor stands above the ground
const DOOR_H = 2.1
const HEAD = 2.1 // window head
const SILL = 0.9
const VENT_SILL = 1.5 // a bathroom ventilator sits high
const CUT = 2.4 // cutaway: walls stop just above the doors and windows
const STOREY = 3.0 // floor to roof slab
const SLAB = 0.15
const PARAPET = 0.9
const COMPOUND = 1.5

let cache = null

function surfaces() {
  if (cache) return cache
  const t = textures()
  const floor = (map, roughness, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness, metalness: 0, ...extra })
  const plain = (color, roughness = 0.9, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra })
  cache = {
    floors: {
      living: floor(t.vitrified, 0.22),
      family: floor(t.vitrified, 0.22),
      dining: floor(t.marble, 0.18),
      passage: floor(t.vitrified, 0.22),
      bedroom: floor(t.oak, 0.55),
      other: floor(t.walnut, 0.5),
      kitchen: floor(t.kitchen, 0.35),
      bathroom: floor(t.bath, 0.3),
      storage: floor(t.kitchen, 0.5),
      balcony: floor(t.deck, 0.7),
      sitout: floor(t.kota, 0.55),
    },
    grass: floor(t.grass, 0.95),
    pavers: floor(t.pavers, 0.85),
    path: floor(t.path, 0.8),
    asphalt: floor(t.asphalt, 0.9),
    steps: floor(t.sandstone, 0.7),
    terrace: floor(t.terrace, 0.8),
    rugs: t.rugs.map((map) => floor(map, 0.95)),
    wall: plain(0xf3f0ea, 0.92),
    outer: plain(0xf1ebe1, 0.88),
    accent: plain(0x5a5e65, 0.75),
    coping: plain(0xe9e5de, 0.8),
    cap: plain(0x33363b, 0.85),
    plinth: plain(0x8b8276, 0.95),
    slab: plain(0xe9e6e0, 0.9),
    compound: plain(0xd9d1c4, 0.92),
    concrete: plain(0xb9b6ae, 0.95),
    ground: plain(0xd2cfc4, 1),
    kerb: plain(0xe7e4dd, 0.9),
    marking: plain(0xf4f4f0, 0.6),
    door: plain(0x8a5a3b, 0.5),
    entrance: plain(0x4d2f1e, 0.4),
    frame: plain(0x5a3a26, 0.5),
    alu: new THREE.MeshStandardMaterial({ color: 0x4a4f57, roughness: 0.35, metalness: 0.7 }),
    tray: plain(0x9aa3a8, 0.4),
  }
  return cache
}

export function disposeSurfaces() {
  if (!cache) return
  for (const value of Object.values(cache)) {
    if (value.isMaterial) value.dispose()
    else for (const m of Object.values(value)) m.dispose?.()
  }
  cache = null
}

// a box over a plan rectangle [x0, y0, x1, y1], from height h0 to h1
function block(group, [x0, y0, x1, y1], h0, h1, material, { cast = true, receive = true } = {}) {
  if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || h1 - h0 < 1e-4) return null
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h1 - h0, y1 - y0), material)
  mesh.position.set((x0 + x1) / 2, (h0 + h1) / 2, -(y0 + y1) / 2)
  mesh.castShadow = cast
  mesh.receiveShadow = receive
  group.add(mesh)
  return mesh
}

// a flat surface over a plan rectangle, textured in metres
function surface(group, [x0, y0, x1, y1], h, material) {
  const size = material.map?.userData?.size || 1
  const geometry = new THREE.PlaneGeometry(x1 - x0, y1 - y0)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate((x0 + x1) / 2, h, -(y0 + y1) / 2)
  const pos = geometry.attributes.position
  const uv = geometry.attributes.uv
  for (let i = 0; i < pos.count; i += 1) uv.setXY(i, pos.getX(i) / size, -pos.getZ(i) / size)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

const toRect = ([x, y, w, h]) => [x, y, x + w, y + h]

// which way a door or window's room lies from its wall line: +1 = higher coordinates
function roomSide(room, item) {
  if (!room) return 1
  return item.orientation === 'v'
    ? room.x + room.width / 2 > item.position ? 1 : -1
    : room.y + room.depth / 2 > item.position ? 1 : -1
}

// the stretch of wall a door stands in (outside walls are built inside the room)
function doorBand(item, room) {
  const t = item.thickness || 0.23
  const side = roomSide(room, item)
  const outside = item.from === 'outside'
  const [lo, hi] = outside ? (side > 0 ? [item.position, item.position + t] : [item.position - t, item.position]) : [item.position - t / 2, item.position + t / 2]
  return item.orientation === 'v' ? [lo, item.start, hi, item.end] : [item.start, lo, item.end, hi]
}

function railing(group, rect, s, m) {
  const [x0, y0, x1, y1] = rect
  const along = x1 - x0 >= y1 - y0
  const mid = along ? (y0 + y1) / 2 : (x0 + x1) / 2
  const line = (half) => (along ? [x0, mid - half, x1, mid + half] : [mid - half, y0, mid + half, y1])
  block(group, rect, PLINTH, PLINTH + 0.12, s.outer)
  block(group, line(0.008), PLINTH + 0.12, PLINTH + 0.96, m.glass, { cast: false })
  block(group, line(0.03), PLINTH + 0.96, PLINTH + 1.0, m.steel)
}

function doorLeaf(group, door, s) {
  if (!door.hinge || !door.leaf || !door.closed) return
  const [hx, hy] = door.hinge
  const a0 = Math.atan2(door.closed[1] - hy, door.closed[0] - hx)
  let delta = Math.atan2(door.leaf[1] - hy, door.leaf[0] - hx) - a0
  while (delta > Math.PI) delta -= 2 * Math.PI
  while (delta < -Math.PI) delta += 2 * Math.PI
  const a = a0 + delta * 0.8 // open, not quite square to the wall
  const main = door.type === 'entrance'
  const width = door.end - door.start - 0.03
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, DOOR_H - 0.03, main ? 0.055 : 0.04), main ? s.entrance : s.door)
  mesh.position.set(hx + (Math.cos(a) * width) / 2, PLINTH + 0.015 + (DOOR_H - 0.03) / 2, -(hy + (Math.sin(a) * width) / 2))
  mesh.rotation.y = a
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
}

// three steps down from a door to the ground outside it
function steps(group, door, room, s) {
  const out = -roomSide(room, door)
  const along = [door.start - 0.25, door.end + 0.25]
  for (let k = 0; k < 3; k += 1) {
    const a = door.position + out * 0.3 * k
    const b = door.position + out * 0.3 * (k + 1)
    const across = [Math.min(a, b), Math.max(a, b)]
    const rect = door.orientation === 'h' ? [along[0], across[0], along[1], across[1]] : [across[0], along[0], across[1], along[1]]
    block(group, rect, 0, PLINTH - 0.15 * k, s.steps)
  }
}

function windowUnit(group, win, room, top, cutaway, full, s, m) {
  const band = toRect(win.rect)
  const vent = room?.type === 'bathroom' && win.end - win.start <= 0.75
  const sill = vent ? VENT_SILL : SILL
  const h = win.orientation === 'h'
  block(group, band, PLINTH, PLINTH + sill, s.wall)
  if (top > PLINTH + HEAD + 0.01) {
    const lintel = block(group, band, PLINTH + HEAD, top, s.wall)
    if (lintel && cutaway) lintel.material = [s.wall, s.wall, s.cap, s.wall, s.wall, s.wall]
  }
  const mid = h ? (band[1] + band[3]) / 2 : (band[0] + band[2]) / 2
  const strip = (a, b, half) => (h ? [a, mid - half, b, mid + half] : [mid - half, a, mid + half, b])
  const [a, b] = [win.start, win.end]
  const y0 = PLINTH + sill
  const y1 = PLINTH + HEAD
  block(group, strip(a, b, 0.04), y0, y0 + 0.05, s.alu)
  block(group, strip(a, b, 0.04), y1 - 0.05, y1, s.alu)
  block(group, strip(a, a + 0.05, 0.04), y0, y1, s.alu)
  block(group, strip(b - 0.05, b, 0.04), y0, y1, s.alu)
  if (b - a > 1.0) block(group, strip((a + b) / 2 - 0.025, (a + b) / 2 + 0.025, 0.035), y0, y1, s.alu)
  block(group, strip(a + 0.05, b - 0.05, 0.006), y0 + 0.05, y1 - 0.05, m.pane, { cast: false })
  // a sunshade (chajja) over windows in outside walls, on the full-height house
  if (full) {
    const lo = h ? band[1] : band[0]
    const hi = h ? band[3] : band[2]
    const outward = Math.abs(lo - win.position) < 1e-3 ? -1 : Math.abs(hi - win.position) < 1e-3 ? 1 : 0
    if (outward) {
      const c0 = win.position
      const c1 = win.position + outward * 0.5
      const across = [Math.min(c0, c1), Math.max(c0, c1)]
      const rect = h ? [a - 0.15, across[0], b + 0.15, across[1]] : [across[0], a - 0.15, across[1], b + 0.15]
      block(group, rect, PLINTH + HEAD + 0.12, PLINTH + HEAD + 0.19, s.slab)
    }
  }
}

function furniturePiece(group, item, s, m) {
  const [x0, y0, x1, y1] = item.rect
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const base = item.kind === 'car' ? 0 : PLINTH
  if (item.kind === 'rug') {
    const mesh = surface(group, item.rect, PLINTH + 0.004, s.rugs[Math.round(cx * 7 + cy * 3) % s.rugs.length])
    const uv = mesh.geometry.attributes.uv
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, i % 2, i < 2 ? 1 : 0)
    return
  }
  if (item.kind === 'shower') {
    const [sx, sy] = item.corner
    surface(group, item.rect, PLINTH + 0.015, s.tray)
    const glassX = sx < 0 ? x1 : x0
    const glassY = sy < 0 ? y1 : y0
    block(group, [glassX - 0.005, y0, glassX + 0.005, y1], PLINTH, PLINTH + 2.0, m.glass, { cast: false })
    block(group, [x0, glassY - 0.005, x1, glassY + 0.005], PLINTH, PLINTH + 2.0, m.glass, { cast: false })
    block(group, [glassX - 0.012, y0, glassX + 0.012, y1], PLINTH + 1.98, PLINTH + 2.0, m.steel)
    const wx = sx < 0 ? x0 + 0.08 : x1 - 0.08
    const wy = sy < 0 ? y0 + 0.08 : y1 - 0.08
    block(group, [wx - 0.1, wy - 0.1, wx + 0.1, wy + 0.1], PLINTH + 2.0, PLINTH + 2.03, m.steel)
    return
  }
  const builder = FURNITURE[item.kind]
  if (!builder) return
  const alongX = item.facing === 'n' || item.facing === 's'
  const w = alongX ? x1 - x0 : y1 - y0
  const d = alongX ? y1 - y0 : x1 - x0
  // an along-the-wall plan coordinate in the piece's own frame
  const centre = alongX ? cx : cy
  const sign = item.facing === 's' || item.facing === 'e' ? 1 : -1
  const local = (v) => (v === null || v === undefined ? null : sign * (v - centre))
  const options = { ...item, sink: local(item.sink), hob: local(item.hob) }
  const piece = builder(w, d, options, m)
  piece.position.set(cx, base, -cy)
  piece.rotation.y = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[item.facing]
  group.add(piece)
}

// stretches of a boundary line not taken by the house's own walls or by gates
function freeStretches(lo, hi, taken) {
  const out = []
  let cursor = lo
  for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) {
    if (a > cursor + 0.01) out.push([cursor, Math.min(a, hi)])
    cursor = Math.max(cursor, b)
  }
  if (hi > cursor + 0.01) out.push([cursor, hi])
  return out
}

function site(group, plan, s, m) {
  const W = plan.building.width
  const D = plan.building.depth
  const plot = Boolean(plan.plot) || (plan.open_spaces || []).length > 0
  const land = landscape(plan)
  const front = plot ? 0 : -3.2
  // the ground, the road and the footpath
  surface(group, [-160, -160, 160, 160], -0.02, s.ground)
  surface(group, [-30, front - 9.2, W + 30, front - 2.0], 0.006, s.asphalt)
  block(group, [-30, front - 2.0, W + 30, front], -0.02, 0.1, s.kerb, { cast: false })
  for (let x = -29; x < W + 30; x += 3.2) block(group, [x, front - 5.66, x + 1.6, front - 5.54], 0.006, 0.012, s.marking, { cast: false })
  if (!plot) {
    surface(group, [-6, front, W + 6, D + 6], 0.004, s.grass)
    const door = land.path
    if (door) surface(group, [door[0], front, door[2], 0], 0.012, s.path)
  }
  for (const o of plan.open_spaces || []) {
    const rect = [o.x, o.y, o.x + o.width, o.y + o.depth]
    surface(group, rect, o.type === 'parking' ? 0.008 : 0.004, o.type === 'parking' ? s.pavers : s.grass)
  }
  if (land.path) surface(group, land.path, 0.012, s.path)
  for (const [k, [x, y, r]] of land.trees.entries()) {
    const t = tree(r, m, k + 1)
    t.position.set(x, 0, -y)
    group.add(t)
  }
  if (land.shrubs.length) {
    const shrubs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 1), m.leafDark, land.shrubs.length)
    const matrix = new THREE.Matrix4()
    land.shrubs.forEach(([x, y], k) => {
      const scale = 0.85 + ((k * 37) % 10) / 25
      matrix.compose(new THREE.Vector3(x, 0.26 * scale, -y), new THREE.Quaternion(), new THREE.Vector3(scale, scale * 0.85, scale))
      shrubs.setMatrixAt(k, matrix)
    })
    shrubs.castShadow = true
    shrubs.receiveShadow = true
    group.add(shrubs)
  }
  if (!plot) return
  // the compound wall round the plot, with gates on the road; none where the
  // house itself stands on the boundary
  const rooms = plan.rooms || []
  const onEdge = (test, a, b) => rooms.filter(test).map((r) => [r[a], r[a] + r[b]])
  const edges = [
    ['front', 0, W, [...onEdge((r) => r.y < 0.01, 'x', 'width'), ...land.gates.map((g) => [g.start, g.end])]],
    ['back', 0, D, onEdge((r) => r.x < 0.01, 'y', 'depth')],
    ['side', 0, D, onEdge((r) => r.x + r.width > W - 0.01, 'y', 'depth')],
    ['rear', 0, W, onEdge((r) => r.y + r.depth > D - 0.01, 'x', 'width')],
  ]
  const t = 0.2
  for (const [name, lo, hi, taken] of edges) {
    for (const [a, b] of freeStretches(lo, hi, taken)) {
      const rect = name === 'front' ? [a, 0, b, t] : name === 'back' ? [0, a, t, b] : name === 'side' ? [W - t, a, W, b] : [a, D - t, b, D]
      block(group, rect, 0, COMPOUND, s.compound)
      const cap = name === 'front' || name === 'rear' ? [rect[0], rect[1] - 0.03, rect[2], rect[3] + 0.03] : [rect[0] - 0.03, rect[1], rect[2] + 0.03, rect[3]]
      block(group, cap, COMPOUND, COMPOUND + 0.06, s.plinth)
    }
  }
  for (const gate of land.gates) {
    for (const x of [gate.start - 0.35, gate.end]) {
      block(group, [x, 0, x + 0.35, 0.35], 0, COMPOUND + 0.25, s.plinth)
      block(group, [x - 0.04, -0.04, x + 0.39, 0.39], COMPOUND + 0.25, COMPOUND + 0.32, s.compound)
    }
  }
}

// mode 'cutaway' (walls cut just above the doors, no roof) or 'full'
// (full-height walls, roof slab and parapet)
export function buildModel(plan, { mode = 'cutaway', furniture = true } = {}) {
  const s = surfaces()
  const m = materials()
  const group = new THREE.Group()
  const cutaway = mode !== 'full'
  const top = PLINTH + (cutaway ? CUT : STOREY)
  const rooms = plan.rooms || []
  const byId = Object.fromEntries(rooms.map((r) => [r.id, r]))

  site(group, plan, s, m)

  for (const room of rooms) {
    const rect = [room.x, room.y, room.x + room.width, room.y + room.depth]
    block(group, rect, 0, PLINTH, s.plinth)
    surface(group, rect, PLINTH + 0.002, s.floors[room.type] || s.floors.other)
  }

  const wallMats = (kind) => {
    const side = kind === 'exterior' ? s.outer : s.wall
    return cutaway ? [side, side, s.cap, side, side, side] : side
  }
  for (const wall of plan.walls || []) {
    const rect = toRect(wall.rect)
    if (wall.kind === 'railing') {
      railing(group, rect, s, m)
      continue
    }
    const mesh = block(group, rect, PLINTH, top, s.wall)
    if (mesh) mesh.material = wallMats(wall.kind)
  }

  for (const door of plan.doors || []) {
    const room = byId[door.room]
    const width = door.end - door.start
    const railed = ['balcony', 'sitout'].includes(room?.type) && door.from === 'outside'
    if (!railed && (door.type !== 'opening' || width < 2.0)) {
      const band = doorBand(door, room)
      const lintel = block(group, band, PLINTH + DOOR_H, top, s.wall)
      if (lintel) lintel.material = wallMats(door.thickness >= 0.2 ? 'exterior' : 'interior')
      if (door.type !== 'opening') {
        const h = door.orientation === 'h'
        const [lo, hi] = h ? [band[1], band[3]] : [band[0], band[2]]
        const jamb = (a, b) => (h ? [a, lo, b, hi] : [lo, a, hi, b])
        block(group, jamb(door.start, door.start + 0.045), PLINTH, PLINTH + DOOR_H, s.frame)
        block(group, jamb(door.end - 0.045, door.end), PLINTH, PLINTH + DOOR_H, s.frame)
        block(group, jamb(door.start, door.end), PLINTH + DOOR_H - 0.045, PLINTH + DOOR_H, s.frame)
      }
    }
    if (door.type !== 'opening') doorLeaf(group, door, s)
    if (door.from === 'outside') steps(group, door, room, s)
  }

  for (const win of plan.windows || []) {
    if (win.rect) windowUnit(group, win, byId[win.room], top, cutaway, !cutaway, s, m)
  }

  if (!cutaway) {
    const roof = PLINTH + STOREY + SLAB
    for (const room of rooms) {
      const rect = [room.x, room.y, room.x + room.width, room.y + room.depth]
      block(group, rect, PLINTH + STOREY, roof, s.slab)
      surface(group, rect, roof + 0.002, s.terrace)
      if (['balcony', 'sitout'].includes(room.type)) {
        for (const [x, y] of [[room.x, room.y], [room.x + room.width - 0.23, room.y], [room.x, room.y + room.depth - 0.23],
          [room.x + room.width - 0.23, room.y + room.depth - 0.23]]) {
          block(group, [x, y, x + 0.23, y + 0.23], PLINTH, PLINTH + STOREY, s.outer)
        }
      }
    }
    // round the outline of the roof: a projecting slab edge, and a parapet
    // with a coping on top
    for (const room of rooms) {
      for (const part of edgeParts(rooms, room)) {
        if (part.other) continue
        const { o, c, s: a, e: b, inward } = part
        const band = (from, to, extend = 0) => {
          const lo = Math.min(c + inward * from, c + inward * to)
          const hi = Math.max(c + inward * from, c + inward * to)
          return o === 'v' ? [lo, a - extend, hi, b + extend] : [a - extend, lo, b + extend, hi]
        }
        block(group, band(-0.3, 0.05, 0.3), PLINTH + STOREY - 0.04, roof + 0.03, s.coping)
        block(group, band(0, 0.2), roof + 0.03, roof + PARAPET, s.accent)
        block(group, band(-0.04, 0.24), roof + PARAPET, roof + PARAPET + 0.05, s.coping)
      }
    }
  }

  if (furniture) {
    for (const item of furnish(plan)) furniturePiece(group, item, s, m)
  } else {
    for (const item of furnish(plan).filter((i) => i.kind === 'car')) furniturePiece(group, item, s, m)
  }

  // room names, standing on the floor (or over the roof)
  const labels = rooms
    .filter((r) => r.type !== 'passage' || r.width * r.depth > 4)
    .map((r) => ({
      text: r.label,
      sub: (r.size_label || '').replace(' x ', ' × '),
      position: new THREE.Vector3(r.x + r.width / 2, cutaway ? top + 0.1 : PLINTH + STOREY + SLAB + 0.2, -(r.y + r.depth / 2)),
    }))

  const xs = rooms.flatMap((r) => [r.x, r.x + r.width])
  const ys = rooms.flatMap((r) => [r.y, r.y + r.depth])
  const plot = Boolean(plan.plot) || (plan.open_spaces || []).length > 0
  const x0 = plot ? 0 : Math.min(...xs)
  const x1 = plot ? plan.building.width : Math.max(...xs)
  const y0 = plot ? 0 : Math.min(...ys)
  const y1 = plot ? plan.building.depth : Math.max(...ys)
  const height = cutaway ? top : PLINTH + STOREY + SLAB + PARAPET
  const center = new THREE.Vector3((x0 + x1) / 2, height / 3, -(y0 + y1) / 2)
  const radius = Math.hypot(x1 - x0, y1 - y0, height) / 2
  // the house alone, for the front view
  const hx0 = Math.min(...xs)
  const hx1 = Math.max(...xs)
  const hy0 = Math.min(...ys)
  const hy1 = Math.max(...ys)
  const house = {
    center: new THREE.Vector3((hx0 + hx1) / 2, height * 0.42, -(hy0 + hy1) / 2),
    radius: Math.hypot(hx1 - hx0, height) / 2 + 1,
    front: -hy0,
  }
  return { group, labels, bounds: { center, radius, size: [x1 - x0, y1 - y0], height, house } }
}

export function disposeGroup(group) {
  group.traverse((object) => {
    if (object.geometry) object.geometry.dispose()
  })
}
