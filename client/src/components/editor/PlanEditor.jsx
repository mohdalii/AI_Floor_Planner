import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Loader, Note } from '../Feedback'
import { DoorTool, PointerTool, Redo, RoomTool, Undo, WallTool, WindowTool } from '../icons'
import PlanSheet from '../sheet/PlanSheet'
import { feetInches, formatArea } from '../../utils/format'
import * as E from './editing'
import EditLayer from './EditLayer'
import Inspector from './Inspector'
import usePlanEditor from './usePlanEditor'
import './editor.css'

const TOOLS = [
  { key: 'select', label: 'Select', short: 'V', Icon: PointerTool,
    hint: 'Drag a wall to stretch it, a room to move it, a door or window along its wall. Click anything to change it.' },
  { key: 'room', label: 'Room', short: 'R', Icon: RoomTool,
    hint: 'Drag out the new room - on open ground, or across one end of a room to take that end off it.' },
  { key: 'door', label: 'Door', short: 'D', Icon: DoorTool,
    hint: 'Click a wall to put a door in it. It opens into the room on the side you point from.' },
  { key: 'window', label: 'Window', short: 'W', Icon: WindowTool, hint: "Click a room's wall to put a window in it." },
  { key: 'wall', label: 'Wall', short: 'E', Icon: WallTool,
    hint: 'Click a wall between two rooms to take it down - or a dashed opening to build the wall back.' },
]
const TYPE_LABEL = Object.fromEntries(E.ROOM_TYPES.map(({ type, label }) => [type, label]))
const CURSORS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' }
const DRAG_START = 4 // screen px before a press becomes a drag
const MARGIN = 3 // m of paper round a plan with no plot, to build out into

// the selection as it stands in `plan` - a wall is looked up again, as its
// stretch may have changed
function resolve(plan, selected) {
  if (!selected) return null
  if (selected.kind === 'room' || selected.kind === 'parking') return E.findItem(plan, selected.id) ? selected : null
  if (selected.kind === 'door') return plan.doors.some((d) => d.id === selected.id) ? selected : null
  if (selected.kind === 'window') return plan.windows.some((w) => w.id === selected.id) ? selected : null
  if (selected.kind === 'wall') {
    const { room, o, c, s, e } = selected.part
    const mid = (s + e) / 2
    const part = E.wallParts(plan).find(
      (p) => p.room === room && p.o === o && Math.abs(p.c - c) < 1e-4 && p.s - 1e-6 <= mid && mid <= p.e + 1e-6,
    )
    return part ? { kind: 'wall', part } : null
  }
  return null
}

const sizeText = (w, d) => `${feetInches(w)} × ${feetInches(d)} (${w.toFixed(2)} × ${d.toFixed(2)} m)`

// The plan sheet as an editor: tools above the drawing, the properties of
// the selection in the title block, and every change redrawn and checked.
export default function PlanEditor({ plan: initial, project, rev, client, date, unit = 'ft', doneLabel = 'Done', saving = false,
  onDone, onCancel }) {
  const editor = usePlanEditor(initial)
  const { plan, busy } = editor
  const [tool, setTool] = useState('select')
  const [roomType, setRoomType] = useState('bedroom')
  const [doorStyle, setDoorStyle] = useState('door')
  const [selection, setSelection] = useState(null)
  const [hover, setHover] = useState(null)
  const [drag, setDrag] = useState(null)
  const [flash, setFlash] = useState('')
  const [scale, setScale] = useState(50) // screen px per metre
  const svgRef = useRef(null)
  const selected = useMemo(() => resolve(plan, selection), [plan, selection])
  const labels = useMemo(() => Object.fromEntries(plan.rooms.map((r) => [r.id, r.label])), [plan])

  // the drawing's scale sets the size of handles and how near counts as "on" a wall
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return undefined
    const observer = new ResizeObserver(() => {
      const m = svg.getScreenCTM()
      if (m) setScale(m.a)
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!flash) return undefined
    const timer = setTimeout(() => setFlash(''), 6000)
    return () => clearTimeout(timer)
  }, [flash])

  // edits live only here until Done: ask before the page is closed or reloaded
  const changed = editor.changes > 0
  useEffect(() => {
    if (!changed) return undefined
    const warn = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])

  const say = (message) => setFlash(message)

  const apply = async (next) => {
    if (busy) {
      say('Still drawing the last change - try again in a moment.')
      return false
    }
    setFlash('')
    return editor.commit(next)
  }

  const toPlan = (event) => {
    const m = svgRef.current.getScreenCTM()
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(m.inverse())
    return { p: [point.x, plan.building.depth - point.y], s: m.a }
  }
  const tolerance = (event, s) => (event.pointerType === 'touch' ? 16 : 8) / s

  const handleAt = (p, tol) => {
    if (selected?.kind !== 'room' && selected?.kind !== 'parking') return null
    const found = E.handlePoints(E.box(E.findItem(plan, selected.id))).find(
      ([, x, y]) => Math.abs(p[0] - x) <= tol && Math.abs(p[1] - y) <= tol,
    )
    return found ? found[0] : null
  }

  // what the pointer is over, and for the door and window tools what would be put there
  const hoverAt = (p, tol) => {
    if (tool === 'select') {
      const handle = handleAt(p, tol)
      return handle ? { handle, p } : { hit: E.hitTest(plan, p, tol), p }
    }
    if (tool === 'room') return { p: E.snapPoint(plan, p, tol) }
    if (tool === 'door' || tool === 'window') {
      const hit = E.hitTest(plan, p, tol, { openings: false, rooms: false })
      if (!hit) return { p }
      const along = hit.part.o === 'v' ? p[1] : p[0]
      const ghost = tool === 'door' ? E.placeDoor(plan, hit.part, along, { style: doorStyle }) : E.placeWindow(plan, hit.part, along)
      return { hit, ghost, p }
    }
    const hit = E.hitTest(plan, p, tol, { rooms: false })
    if (hit?.kind === 'door') {
      const door = plan.doors.find((d) => d.id === hit.id)
      return { hit: door.type === 'opening' && door.from !== 'outside' ? hit : null, p }
    }
    return { hit: hit?.kind === 'wall' && hit.part.other ? hit : null, p }
  }

  const onPointerDown = (event) => {
    if (event.button !== 0) return
    const { p, s } = toPlan(event)
    const tol = tolerance(event, s)
    event.currentTarget.setPointerCapture(event.pointerId)
    const base = { origin: [event.clientX, event.clientY], p0: p, moved: false }
    if (tool === 'select') {
      const handle = handleAt(p, tol)
      if (handle) {
        setDrag({ ...base, type: 'resize', id: selected.id, handle, rect: E.box(E.findItem(plan, selected.id)) })
        return
      }
      const hit = E.hitTest(plan, p, tol)
      if (!hit) {
        setSelection(null)
        setDrag(null)
      } else if (hit.kind === 'wall') {
        const along = hit.part.o === 'v' ? p[1] : p[0]
        const group = E.stretchGroup(plan, hit.part.o, hit.part.c, along)
        const range = E.stretchRange(plan, group, hit.part.o, hit.part.c)
        setSelection({ kind: 'wall', part: hit.part })
        setDrag({ ...base, type: 'stretch', part: hit.part, group, range, value: hit.part.c })
      } else if (hit.kind === 'door' || hit.kind === 'window') {
        setSelection(hit)
        setDrag({ ...base, type: 'slide', kind: hit.kind, id: hit.id, delta: 0 })
      } else {
        setSelection(hit)
        setDrag({ ...base, type: 'move', id: hit.id, dx: 0, dy: 0 })
      }
    } else if (tool === 'room') {
      const q = E.snapPoint(plan, p, tol)
      setDrag({ ...base, type: 'draw', start: q, end: q })
    } else {
      setDrag({ ...base, type: 'click' })
    }
  }

  const dragTo = (d, p, tol) => {
    if (d.type === 'move') {
      const [dx, dy] = E.snapMove(plan, d.id, p[0] - d.p0[0], p[1] - d.p0[1], tol)
      return { ...d, moved: true, dx, dy }
    }
    if (d.type === 'resize') return { ...d, moved: true, rect: E.resizeRect(plan, d.id, d.handle, p, tol) }
    if (d.type === 'stretch') {
      const { xs, ys } = E.snapLines(plan)
      const [lo, hi] = d.range
      if (lo > hi) return { ...d, moved: true, value: d.part.c, stuck: true }
      const value = Math.min(Math.max(E.snapValue(d.part.o === 'v' ? p[0] : p[1], d.part.o === 'v' ? xs : ys, tol), lo), hi)
      return { ...d, moved: true, value }
    }
    if (d.type === 'slide') {
      const item = (d.kind === 'window' ? plan.windows : plan.doors).find((i) => i.id === d.id)
      return { ...d, moved: true, delta: item.orientation === 'v' ? p[1] - d.p0[1] : p[0] - d.p0[0] }
    }
    if (d.type === 'draw') return { ...d, moved: true, end: E.snapPoint(plan, p, tol) }
    return { ...d, moved: true }
  }

  const onPointerMove = (event) => {
    const { p, s } = toPlan(event)
    const tol = tolerance(event, s)
    if (Math.abs(s - scale) > 0.01) setScale(s)
    if (drag) {
      const far = Math.hypot(event.clientX - drag.origin[0], event.clientY - drag.origin[1]) > DRAG_START
      if (drag.moved || far) setDrag(dragTo(drag, p, tol))
      return
    }
    setHover(hoverAt(p, tol))
  }

  // a press that didn't move: the door, window and wall tools act on clicks
  const click = (p, tol) => {
    if (tool === 'room') return say('Press and drag to draw the room.')
    if (tool === 'door' || tool === 'window') {
      const hit = E.hitTest(plan, p, tol, { openings: false, rooms: false })
      if (!hit) return say(`Click on a wall to put the ${tool} in it.`)
      const along = hit.part.o === 'v' ? p[1] : p[0]
      const item = tool === 'door' ? E.placeDoor(plan, hit.part, along, { style: doorStyle }) : E.placeWindow(plan, hit.part, along)
      if (item.error) return say(item.error)
      setSelection({ kind: tool, id: item.id })
      return apply(tool === 'door' ? E.addDoor(plan, item) : E.addWindow(plan, item))
    }
    if (tool === 'wall') {
      const hit = E.hitTest(plan, p, tol, { rooms: false })
      if (hit?.kind === 'door') {
        const door = plan.doors.find((d) => d.id === hit.id)
        if (door.type === 'opening' && door.from !== 'outside') return apply(E.deleteOpening(plan, 'door', door.id))
        return say('That is a door - pick it with the Select tool to change or delete it.')
      }
      if (hit?.kind !== 'wall') return say('Click a wall between two rooms.')
      const result = E.removeWall(plan, hit.part)
      return result.error ? say(result.error) : apply(result.plan)
    }
    return null
  }

  const finish = (d) => {
    if (d.type === 'move') {
      if (!d.dx && !d.dy) return null
      const item = E.findItem(plan, d.id)
      const rect = E.box(item).map((v, i) => v + (i % 2 ? d.dy : d.dx))
      const blocking = E.clashes(plan, d.id, rect)
      if (blocking.length) return say(`${item.label} would overlap ${blocking[0].label}. Move it onto open ground.`)
      return apply(E.moveRoom(plan, d.id, d.dx, d.dy))
    }
    if (d.type === 'resize') {
      const blocking = E.clashes(plan, d.id, d.rect)
      if (blocking.length) return say(`It would overlap ${blocking[0].label}.`)
      return apply(E.resizeRoom(plan, d.id, d.rect))
    }
    if (d.type === 'stretch') {
      if (d.stuck) return say('This wall cannot move - a room beside it is as small as it goes.')
      if (Math.abs(d.value - d.part.c) < 1e-9) return null
      setSelection({ kind: 'wall', part: { ...d.part, c: d.value } })
      return apply(E.stretch(plan, d.group, d.part.o, d.part.c, d.value))
    }
    if (d.type === 'slide') {
      const next = E.slideOpening(plan, d.kind, d.id, d.delta)
      const item = (d.kind === 'window' ? next.windows : next.doors).find((i) => i.id === d.id)
      if (E.collides(next, item)) return say('It would run into another door or window.')
      return apply(next)
    }
    if (d.type === 'draw') {
      const rect = [Math.min(d.start[0], d.end[0]), Math.min(d.start[1], d.end[1]), Math.max(d.start[0], d.end[0]),
        Math.max(d.start[1], d.end[1])]
      const result = E.addRoom(plan, roomType, rect)
      if (result.error) return say(result.error)
      setSelection({ kind: roomType === 'parking' ? 'parking' : 'room', id: result.id })
      return apply(result.plan)
    }
    return null
  }

  const onPointerUp = (event) => {
    const d = drag
    setDrag(null)
    setHover(null) // what was under the pointer may have moved; the next move finds it again
    if (!d) return
    const { p, s } = toPlan(event)
    if (d.moved) finish(d)
    else click(p, tolerance(event, s))
  }

  const remove = (sel) => {
    if (sel.kind === 'room' || sel.kind === 'parking' || sel.kind === 'door' || sel.kind === 'window') {
      setSelection(null)
      return apply(sel.kind === 'room' || sel.kind === 'parking' ? E.deleteRoom(plan, sel.id) : E.deleteOpening(plan, sel.kind, sel.id))
    }
    const opening = E.openingOn(plan, sel.part)
    if (opening) return apply(E.deleteOpening(plan, 'door', opening.id))
    const result = E.removeWall(plan, sel.part)
    return result.error ? say(result.error) : apply(result.plan)
  }

  // arrow keys: a 3" step (a foot with Shift)
  const nudge = (sel, [ux, uy], steps) => {
    const d = E.GRID * steps
    if (sel.kind === 'room' || sel.kind === 'parking') {
      const item = E.findItem(plan, sel.id)
      const rect = E.box(item).map((v, i) => v + (i % 2 ? uy * d : ux * d))
      if (!E.inPlot(plan, rect)) return say('That would go off the plot.')
      const blocking = E.clashes(plan, sel.id, rect)
      if (blocking.length) return say(`${item.label} would overlap ${blocking[0].label}.`)
      return apply(E.moveRoom(plan, sel.id, ux * d, uy * d))
    }
    if (sel.kind === 'door' || sel.kind === 'window') {
      const item = (sel.kind === 'window' ? plan.windows : plan.doors).find((i) => i.id === sel.id)
      const delta = (item.orientation === 'v' ? uy : ux) * d
      return delta ? apply(E.slideOpening(plan, sel.kind, sel.id, delta)) : null
    }
    const delta = (sel.part.o === 'v' ? ux : uy) * d
    if (!delta) return null
    const group = E.stretchGroup(plan, sel.part.o, sel.part.c, (sel.part.s + sel.part.e) / 2)
    const [lo, hi] = E.stretchRange(plan, group, sel.part.o, sel.part.c)
    const value = sel.part.c + delta
    if (value < lo - 1e-9 || value > hi + 1e-9) return say('The wall cannot go any further that way.')
    setSelection({ kind: 'wall', part: { ...sel.part, c: value } })
    return apply(E.stretch(plan, group, sel.part.o, sel.part.c, value))
  }

  const onKey = useEffectEvent((event) => {
    if (event.target.closest?.('input, select, textarea')) return
    const key = event.key.toLowerCase()
    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
      event.preventDefault()
      if (key === 'y' || event.shiftKey) editor.redo()
      else editor.undo()
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape') {
      if (drag) setDrag(null)
      else if (selection) setSelection(null)
      else setTool('select')
      return
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selected) {
      event.preventDefault()
      remove(selected)
      return
    }
    const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }
    if (arrows[key] && selected) {
      event.preventDefault()
      nudge(selected, arrows[key], event.shiftKey ? 4 : 1)
      return
    }
    const next = TOOLS.find((t) => t.short.toLowerCase() === key)
    if (next) setTool(next.key)
  })

  useEffect(() => {
    const handler = (event) => onKey(event)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // rooms, openings and outlines as they will be when the drag ends
  const preview = useMemo(() => {
    if (!drag?.moved) return null
    if (drag.type === 'move') {
      const item = E.findItem(E.moveRoom(plan, drag.id, drag.dx, drag.dy), drag.id)
      return { rooms: [item], bad: E.clashes(plan, drag.id, E.box(item)).length > 0 }
    }
    if (drag.type === 'resize') {
      const [x0, y0, x1, y1] = drag.rect
      const item = { ...E.findItem(plan, drag.id), x: x0, y: y0, width: x1 - x0, depth: y1 - y0 }
      return { rooms: [item], bad: E.clashes(plan, drag.id, drag.rect).length > 0 }
    }
    if (drag.type === 'stretch') {
      const next = E.stretch(plan, drag.group, drag.part.o, drag.part.c, drag.value)
      const ids = new Set(drag.group.map((e) => e.id))
      const edges = drag.group.map((e) => [e.a0, e.a1]).flat()
      return {
        rooms: [...next.rooms, ...E.parkings(next)].filter((r) => ids.has(r.id)),
        line: [drag.part.o, drag.value, Math.min(...edges), Math.max(...edges)],
        bad: Boolean(drag.stuck),
      }
    }
    if (drag.type === 'slide') {
      const next = E.slideOpening(plan, drag.kind, drag.id, drag.delta)
      const item = (drag.kind === 'window' ? next.windows : next.doors).find((i) => i.id === drag.id)
      return { opening: item, kind: drag.kind, bad: E.collides(next, item) }
    }
    if (drag.type === 'draw') {
      const rect = [Math.min(drag.start[0], drag.end[0]), Math.min(drag.start[1], drag.end[1]), Math.max(drag.start[0], drag.end[0]),
        Math.max(drag.start[1], drag.end[1])]
      return { draw: rect, type: roomType, bad: Boolean(E.addRoom(plan, roomType, rect).error) }
    }
    return null
  }, [drag, plan, roomType])

  // the line under the drawing: what a drag is doing, what is under the pointer, or how to use the tool
  const readout = (() => {
    if (flash) return <span className="readout__flash">{flash}</span>
    if (preview?.rooms && drag.type === 'stretch') {
      const moved = drag.value - drag.part.c
      return (
        <>
          <span className="readout__name">Wall {moved ? `moved ${feetInches(Math.abs(moved))}` : 'not moved'}</span>
          {preview.rooms.map((r) => (
            <span key={r.id}>
              {r.label} {feetInches(drag.part.o === 'v' ? r.width : r.depth)}
            </span>
          ))}
        </>
      )
    }
    if (preview?.rooms) {
      const r = preview.rooms[0]
      return (
        <>
          <span className="readout__name">{r.label}</span>
          <span>{sizeText(r.width, r.depth)}</span>
          {preview.bad && <span className="readout__bad">overlaps another room</span>}
        </>
      )
    }
    if (preview?.draw) {
      const [x0, y0, x1, y1] = preview.draw
      return (
        <>
          <span className="readout__name">New {TYPE_LABEL[roomType]}</span>
          <span>{sizeText(x1 - x0, y1 - y0)}</span>
          <span>{formatArea((x1 - x0) * (y1 - y0))}</span>
        </>
      )
    }
    const hit = hover?.hit
    if (hover?.ghost?.error) return <span className="readout__bad">{hover.ghost.error}</span>
    if (hit?.kind === 'wall') {
      const { part } = hit
      return (
        <>
          <span className="readout__name">{part.other ? `${labels[part.room]} | ${labels[part.other]}` : `Outside wall · ${labels[part.room]}`}</span>
          <span>{feetInches(part.e - part.s)} long</span>
          {tool === 'select' && <span>drag to move it</span>}
          {tool === 'wall' && <span>click to take it down</span>}
        </>
      )
    }
    if (hit?.kind === 'room' || hit?.kind === 'parking') {
      const r = E.findItem(plan, hit.id)
      return (
        <>
          <span className="readout__name">{r.label}</span>
          <span>{(r.size_label || `${feetInches(r.width)} x ${feetInches(r.depth)}`).replace(' x ', ' × ')}</span>
          <span>{formatArea(r.carpet_area ?? r.area)}</span>
        </>
      )
    }
    if (hit?.kind === 'door') {
      const door = plan.doors.find((d) => d.id === hit.id)
      const from = door.from === 'outside' ? 'outside' : labels[door.from]
      return (
        <>
          <span className="readout__name">{door.type === 'opening' ? 'Opening' : door.type === 'entrance' ? 'Main door' : 'Door'}</span>
          <span>{from} → {labels[door.room]}</span>
          <span>{feetInches(door.end - door.start)}</span>
        </>
      )
    }
    if (hit?.kind === 'window') {
      const win = plan.windows.find((w) => w.id === hit.id)
      return (
        <>
          <span className="readout__name">Window</span>
          <span>{labels[win.room]}</span>
          <span>{feetInches(win.end - win.start)}</span>
        </>
      )
    }
    return <span className="readout__hint">{TOOLS.find((t) => t.key === tool).hint}</span>
  })()

  const cursor = (() => {
    if (drag?.moved) return drag.type === 'stretch' ? (drag.part.o === 'v' ? 'ew-resize' : 'ns-resize') : drag.type === 'resize' ? CURSORS[drag.handle] : drag.type === 'draw' ? 'crosshair' : 'grabbing'
    if (tool === 'room') return 'crosshair'
    if (tool === 'door' || tool === 'window') return hover?.ghost && !hover.ghost.error ? 'copy' : 'default'
    if (tool === 'wall') return hover?.hit ? 'pointer' : 'default'
    if (hover?.handle) return CURSORS[hover.handle]
    const hit = hover?.hit
    if (hit?.kind === 'wall') return hit.part.o === 'v' ? 'ew-resize' : 'ns-resize'
    if (hit) return hit.kind === 'door' || hit.kind === 'window' ? 'grab' : 'move'
    return 'default'
  })()

  const done = () => onDone(plan, editor.changes)
  const cancel = () => {
    if (editor.changes && !window.confirm('Leave the editor without keeping your changes?')) return
    onCancel()
  }

  const toolbar = (
    <div className="edit-bar no-print" role="toolbar" aria-label="Plan editing tools">
      <div className="edit-bar__tools" role="radiogroup" aria-label="Tool">
        {TOOLS.map(({ key, label, short, Icon }) => (
          <button key={key} type="button" role="radio" aria-checked={tool === key} className="edit-tool" title={`${label} (${short})`}
            onClick={() => setTool(key)}>
            <Icon />
            <span>{label}</span>
            <kbd>{short}</kbd>
          </button>
        ))}
      </div>
      {tool === 'room' && (
        <label className="edit-bar__option">
          <span className="tb-label">New</span>
          <select className="field field--sm" value={roomType} onChange={(event) => setRoomType(event.target.value)}>
            {E.ROOM_TYPES.map((t) => (
              <option key={t.type} value={t.type}>
                {t.type === 'other' ? 'Other (study, pooja…)' : t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {tool === 'door' && (
        <div className="edit-bar__option insp-seg" role="radiogroup" aria-label="Door or opening">
          {[['door', 'Door'], ['opening', 'Opening']].map(([key, label]) => (
            <button key={key} type="button" role="radio" aria-checked={doorStyle === key} onClick={() => setDoorStyle(key)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="edit-bar__history">
        <button type="button" className="edit-tool edit-tool--icon" onClick={editor.undo} disabled={!editor.canUndo || busy}
          title="Undo (Ctrl+Z)" aria-label="Undo">
          <Undo />
        </button>
        <button type="button" className="edit-tool edit-tool--icon" onClick={editor.redo} disabled={!editor.canRedo || busy}
          title="Redo (Ctrl+Y)" aria-label="Redo">
          <Redo />
        </button>
        <span className="edit-bar__status" aria-live="polite">
          {busy ? <Loader label="Redrawing" /> : `${editor.changes} change${editor.changes === 1 ? '' : 's'}`}
        </span>
      </div>
    </div>
  )

  const actions = (
    <>
      <div className="inspector">
        <Inspector plan={plan} selected={selected} unit={unit} apply={apply} say={say} select={setSelection} />
      </div>
      <div className="tb-save__buttons">
        <button type="button" className="btn btn--ink" onClick={done} disabled={busy || saving}>
          {saving ? 'Saving…' : doneLabel}
        </button>
        <button type="button" className="btn" onClick={cancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </>
  )

  return (
    <div className="plan-editor">
      {(editor.error || editor.notes.length > 0) && (
        <div className="plan-editor__notes no-print">
          {editor.error && <Note onClose={editor.clearError}>{editor.error}</Note>}
          {editor.notes.length > 0 && (
            <Note kind="info" title="Doors and windows that had to go" onClose={editor.clearNotes}>
              <ul className="plan-editor__list">
                {editor.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </Note>
          )}
        </div>
      )}
      <PlanSheet
        plan={plan}
        project={project}
        rev={rev}
        client={client}
        date={date}
        actions={actions}
        editor={{
          toolbar,
          readout,
          drawing: {
            svgRef,
            margin: plan.plot ? 0.6 : MARGIN,
            className: `plan-sheet__plan plan--editing${drag?.moved ? ' plan--dragging' : ''}${busy ? ' plan--busy' : ''}`,
            svgProps: {
              onPointerDown,
              onPointerMove,
              onPointerUp,
              onPointerCancel: () => setDrag(null),
              onPointerLeave: () => !drag && setHover(null),
              style: { cursor, touchAction: 'none' },
            },
            children: (Y) => (
              <EditLayer plan={plan} Y={Y} px={(n) => n / scale} tool={tool} selected={selected} hover={hover} drag={drag}
                preview={preview} />
            ),
          },
        }}
      />
    </div>
  )
}
