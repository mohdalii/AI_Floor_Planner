import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  addRoom,
  edgeParts,
  hitTest,
  IN,
  moveRoom,
  parseLength,
  placeDoor,
  placeWindow,
  removeWall,
  resizeRect,
  setRoomType,
  snapMove,
  stretch,
  stretchGroup,
  stretchRange,
  toSpec,
  wallParts,
  withIds,
} from './editing.js'

// the demo plan: a 3 BHK with a sit-out, sized to fit (no plot)
const sample = withIds(JSON.parse(readFileSync(new URL('../../assets/sample-plan.json', import.meta.url), 'utf8')))
const room = (plan, id) => plan.rooms.find((r) => r.id === id)
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`)

test('a wall between two rooms is seen from both sides', () => {
  const parts = wallParts(sample)
  for (const part of parts.filter((p) => p.other)) {
    const twin = parts.find(
      (q) => q.room === part.other && q.other === part.room && q.o === part.o && Math.abs(q.c - part.c) < 1e-6,
    )
    assert.ok(twin, `${part.room} | ${part.other}`)
    close(twin.s, part.s)
    close(twin.e, part.e)
  }
  const kitchen = edgeParts(sample.rooms, room(sample, 'kitchen_1'))
  assert.ok(kitchen.some((p) => p.o === 'v' && p.c === 0 && p.other === null), 'the left wall faces outside')
})

test('what is under the pointer', () => {
  const living = room(sample, 'living_1')
  assert.deepEqual(hitTest(sample, [living.x + living.width / 2, living.y + living.depth / 2], 0.1), { kind: 'room', id: 'living_1' })
  const c = living.x + living.width
  const wall = hitTest(sample, [c - 0.02, 3.0], 0.1, { openings: false })
  assert.equal(wall.kind, 'wall')
  assert.equal(wall.part.room, 'living_1', 'the side the pointer is on')
  assert.equal(wall.part.other, 'bedroom_3')
  const door = sample.doors.find((d) => d.room === 'bedroom_3' && d.from === 'living_1')
  assert.deepEqual(hitTest(sample, [c, (door.start + door.end) / 2], 0.1), { kind: 'door', id: door.id })
})

test('stretching a wall moves every room edge on it that has to move', () => {
  const living = room(sample, 'living_1')
  const c = living.x + living.width
  const group = stretchGroup(sample, 'v', c, 3.0)
  // bedroom 1 shares the line with the hall, and the bath beside the hall shares it with bedroom 1
  assert.deepEqual(group.map((e) => e.id).sort(), ['bathroom_1', 'bedroom_1', 'bedroom_3', 'living_1'])
  const [lo, hi] = stretchRange(sample, group, 'v', c)
  close(lo, room(sample, 'bathroom_1').x + 0.9)
  const bed3 = room(sample, 'bedroom_3')
  close(hi, bed3.x + bed3.width - 0.9)

  const moved = stretch(sample, group, 'v', c, c + 0.3)
  close(room(moved, 'living_1').width, living.width + 0.3)
  close(room(moved, 'bedroom_3').x, c + 0.3)
  close(room(moved, 'bedroom_3').width, bed3.width - 0.3)
  close(room(moved, 'bathroom_1').width, room(sample, 'bathroom_1').width + 0.3)
  for (const d of moved.doors.filter((d) => d.orientation === 'v' && ['bedroom_1', 'bedroom_3', 'bathroom_1'].includes(d.room))) {
    close(d.position, c + 0.3)
  }
  assert.deepEqual(room(moved, 'kitchen_1'), room(sample, 'kitchen_1'))
})

test('a new room on open ground, or taking the end off a room', () => {
  const W = sample.building.width
  const outside = addRoom(sample, 'other', [W, 0, W + 3, 3])
  assert.equal(outside.error, undefined)
  assert.equal(room(outside.plan, outside.id).label, 'Room')

  // a bath across the back of bedroom 2
  const bed2 = room(sample, 'bedroom_2')
  const top = bed2.y + bed2.depth
  const bath = addRoom(sample, 'bathroom', [0, top - 1.5, bed2.width, top])
  assert.equal(bath.error, undefined)
  close(room(bath.plan, 'bedroom_2').depth, bed2.depth - 1.5)
  const label = room(bath.plan, bath.id).label
  assert.ok(!sample.rooms.some((r) => r.label === label), `${label} is a new label`)

  assert.match(addRoom(sample, 'other', [0, bed2.y + 1.5, bed2.width, bed2.y + 2.5]).error, /in two/)
  assert.match(addRoom(sample, 'other', [0.5, bed2.y + 1.5, 1.6, bed2.y + 2.5]).error, /odd shape/)

  // covering a room takes its place, and its doors go with it
  const store = room(sample, 'storage_1')
  const study = addRoom(sample, 'other', [store.x, store.y, store.x + store.width, store.y + store.depth])
  assert.equal(room(study.plan, 'storage_1'), undefined)
  assert.ok(!study.plan.doors.some((d) => d.room === 'storage_1' || d.from === 'storage_1'))
})

test('doors and windows go where the pointer is', () => {
  const kitchenWall = edgeParts(sample.rooms, room(sample, 'kitchen_1')).find((p) => p.o === 'v' && p.c === 0)
  // the kitchen's window is in that wall
  assert.match(placeDoor(sample, kitchenWall, 1.7).error, /already/)
  const bare = { ...sample, windows: [] }
  const door = placeDoor(bare, kitchenWall, 1.7)
  assert.equal(door.error, undefined)
  assert.equal(door.type, 'door')
  assert.equal(door.from, 'outside')
  close(door.end - door.start, 36 * IN)
  close((door.start + door.end) / 2, 1.7)

  // the sit-out's railing takes steps, not a door
  const front = edgeParts(sample.rooms, room(sample, 'sitout_1')).find((p) => p.o === 'h' && p.c === 0)
  const steps = placeDoor(sample, front, 8.0)
  assert.equal(steps.type, 'opening')
  // ...and not on top of the steps that are there already
  assert.match(placeDoor(sample, front, 6.2).error, /already/)

  assert.match(placeWindow(sample, front, 8.0).error, /no windows/)
  const window = placeWindow(bare, kitchenWall, 1.7)
  assert.equal(window.error, undefined)
  close(window.end - window.start, 1.2)
})

test('taking a wall down', () => {
  const part = wallParts(sample).find((p) => p.room === 'living_1' && p.other === 'bedroom_3')
  const { plan } = removeWall(sample, part)
  const opening = plan.doors.at(-1)
  assert.equal(opening.type, 'opening')
  close(opening.start, part.s)
  close(opening.end, part.e)
  assert.ok(!plan.doors.some((d) => d.room === 'bedroom_3' && d.from === 'living_1' && d.type === 'door'))
  const outer = wallParts(sample).find((p) => p.room === 'kitchen_1' && p.other === null)
  assert.match(removeWall(sample, outer).error, /between two rooms/)
})

test('moving and resizing rooms snaps to the walls around them', () => {
  const [dx] = snapMove(sample, 'balcony_1', 0.05, 0, 0.1)
  close(dx, 0) // back in line with the sit-out
  const moved = moveRoom(sample, 'balcony_1', 1, 0)
  const before = sample.doors.find((d) => d.room === 'balcony_1')
  const after = moved.doors.find((d) => d.id === before.id)
  close(after.start, before.start + 1)

  const bed2 = room(sample, 'bedroom_2')
  // dragged up into balcony 2: stops at it
  assert.deepEqual(resizeRect(sample, 'bedroom_2', 'n', [1, 9.2], 0.05).map((v) => +v.toFixed(4)),
    [bed2.x, bed2.y, bed2.x + bed2.width, bed2.y + bed2.depth].map((v) => +v.toFixed(4)))
  const shrunk = resizeRect(sample, 'bedroom_2', 'n', [1, 6.0], 0.05)
  close(shrunk[3], Math.round(6.0 / (3 * IN)) * 3 * IN)
})

test('a room keeps a label of its own when its type changes', () => {
  const study = setRoomType(sample, 'storage_1', 'other')
  assert.equal(room(study, 'storage_1').label, 'Room')
  const named = setRoomType({ ...sample, rooms: sample.rooms.map((r) => (r.id === 'storage_1' ? { ...r, label: 'Pooja' } : r)) },
    'storage_1', 'other')
  assert.equal(room(named, 'storage_1').label, 'Pooja')
  const balcony = setRoomType(sample, 'kitchen_1', 'balcony')
  assert.ok(!balcony.windows.some((w) => w.room === 'kitchen_1'), 'open-air rooms lose their windows')
})

test('reads lengths the way people write them', () => {
  const ft6 = (12 * 12 + 6) * IN
  for (const text of [`12'6"`, `12' 6"`, `12'-6"`, '12-6', '12 ft 6 in', '12.5', `12.5'`]) close(parseLength(text, 'ft'), ft6)
  close(parseLength('3.6 m'), 3.6)
  close(parseLength('3600mm'), 3.6)
  close(parseLength('3.6', 'm'), 3.6)
  close(parseLength('30"'), 30 * IN)
  assert.equal(parseLength('big'), null)
  assert.equal(parseLength(''), null)
})

test('the spec sent to the server', () => {
  const spec = toSpec(sample)
  assert.equal(spec.rooms.length, sample.rooms.length)
  assert.deepEqual(Object.keys(spec.doors[0]).sort(),
    ['end', 'from', 'hinge_at_start', 'id', 'orientation', 'position', 'room', 'start', 'type'])
  assert.equal(spec.walls, undefined)
  assert.equal(spec.cost.quality, sample.cost.quality)
})
