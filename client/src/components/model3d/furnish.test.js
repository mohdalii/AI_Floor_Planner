import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { furnish, landscape, wayIn } from './furnish.js'

// the demo plan (3 BHK with a sit-out, no plot) and a plot plan with parking
const sample = JSON.parse(readFileSync(new URL('../../assets/sample-plan.json', import.meta.url), 'utf8'))

const overlaps = (a, b, gap = 0.02) =>
  Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > gap && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > gap

test('every room that should be furnished is', () => {
  const items = furnish(sample)
  const kinds = (roomType) => {
    const ids = sample.rooms.filter((r) => r.type === roomType).map((r) => r.id)
    return items.filter((i) => ids.includes(i.room)).map((i) => i.kind)
  }
  for (const bedroom of sample.rooms.filter((r) => r.type === 'bedroom')) {
    const mine = items.filter((i) => i.room === bedroom.id).map((i) => i.kind)
    assert.ok(mine.includes('bed'), `${bedroom.label} has a bed`)
    assert.ok(mine.includes('wardrobe'), `${bedroom.label} has a wardrobe`)
  }
  assert.ok(kinds('living').includes('sofa'))
  assert.ok(kinds('living').includes('dining'), 'living / dining gets a dining table')
  assert.ok(kinds('kitchen').includes('counter'))
  for (const bath of sample.rooms.filter((r) => r.type === 'bathroom')) {
    assert.ok(items.some((i) => i.room === bath.id && i.kind === 'wc'), `${bath.label} has a WC`)
  }
})

test('furniture stays inside its room, clear of other pieces and door swings', () => {
  const items = furnish(sample)
  const rooms = Object.fromEntries(sample.rooms.map((r) => [r.id, r]))
  for (const item of items) {
    const room = rooms[item.room]
    const [x0, y0, x1, y1] = room.clear
    const [a, b, c, d] = item.rect
    assert.ok(a >= x0 - 1e-6 && b >= y0 - 1e-6 && c <= x1 + 1e-6 && d <= y1 + 1e-6, `${item.kind} in ${room.label} is inside it`)
  }
  const solid = items.filter((i) => !['rug', 'upper'].includes(i.kind))
  for (let i = 0; i < solid.length; i += 1) {
    for (let j = i + 1; j < solid.length; j += 1) {
      assert.ok(!overlaps(solid[i].rect, solid[j].rect), `${solid[i].kind} and ${solid[j].kind} overlap`)
    }
  }
  // nothing stands where a door swings into a room
  for (const door of sample.doors.filter((d) => d.type !== 'opening' && d.hinge)) {
    const [hx, hy] = door.hinge
    const r = door.end - door.start
    const swing = [Math.min(hx, door.leaf[0], door.closed[0]), Math.min(hy, door.leaf[1], door.closed[1]),
      Math.max(hx, door.leaf[0], door.closed[0]), Math.max(hy, door.leaf[1], door.closed[1])]
    assert.ok(Math.abs(swing[2] - swing[0] - r) < 0.3 || Math.abs(swing[3] - swing[1] - r) < 0.3)
    for (const item of solid.filter((i) => i.room === door.room)) {
      assert.ok(!overlaps(item.rect, swing, 0.05), `${item.kind} blocks the door into ${door.room}`)
    }
  }
})

test('pieces face into the room', () => {
  for (const item of furnish(sample)) {
    assert.ok(['n', 's', 'e', 'w'].includes(item.facing), item.kind)
  }
})

test('the way in, the path to it and the gates', () => {
  const door = wayIn(sample)
  assert.equal(sample.rooms.find((r) => r.id === door.room).type, 'sitout', 'through the sit-out steps')
  const plot = {
    ...sample,
    plot: { width: 12, depth: 16 },
    building: { width: 12, depth: 16 },
    rooms: sample.rooms.map((r) => ({ ...r, y: r.y + 4 })),
    doors: sample.doors.map((d) => (d.orientation === 'h' ? { ...d, position: d.position + 4 } : { ...d, start: d.start + 4, end: d.end + 4 })),
    open_spaces: [{ id: 'open_1', type: 'open', x: 0, y: 0, width: 12, depth: 4, front: true }],
  }
  const land = landscape(plot)
  const steps = wayIn(plot)
  const x = (steps.start + steps.end) / 2
  assert.deepEqual(land.path.map((v) => +v.toFixed(3)), [x - 0.6, 0, x + 0.6, steps.position].map((v) => +v.toFixed(3)))
  assert.ok(land.gates.some((g) => g.kind === 'gate' && g.start < x && g.end > x), 'a gate where the path meets the road')
  assert.ok(land.trees.length >= 1, 'a tree in the front yard')
  for (const [tx, ty, r] of land.trees) {
    assert.ok(tx - r > land.path[2] + 0.5 || tx + r < land.path[0] - 0.5, 'trees keep off the path')
    assert.ok(ty - r >= -1e-6 && ty + r <= 4 + 1e-6, 'trees stand in the yard')
  }
})

test('cars go in the parking, nose to the road', () => {
  const plan = {
    ...sample,
    open_spaces: [{ id: 'parking_1', type: 'parking', x: 0, y: 0, width: 3, depth: 5.5, cars: 1 }],
  }
  const car = furnish(plan).find((i) => i.kind === 'car')
  assert.equal(car.facing, 's')
  assert.ok(car.rect[0] >= 0 && car.rect[2] <= 3 && car.rect[1] >= 0 && car.rect[3] <= 5.5)
})
