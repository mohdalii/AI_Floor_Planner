import { useState } from 'react'
import { RoomGlyph, Swap, Trash } from '../icons'
import { feetInches, formatArea } from '../../utils/format'
import * as E from './editing'

const DOOR_KINDS = [
  ['door', 'Door'],
  ['entrance', 'Main door'],
  ['opening', 'Opening'],
]

const show = (m, unit) => (unit === 'm' ? `${m.toFixed(2)} m` : feetInches(m))
const other = (m, unit) => (unit === 'm' ? feetInches(m) : `${m.toFixed(2)} m`)

// A length typed the way it is written on drawings - 12'6", 3.8 m - set
// on Enter or when the field is left.
function LengthField({ label, value, unit, onSet, onBad }) {
  const [text, setText] = useState(() => show(value, unit))
  const set = () => {
    const metres = E.parseLength(text, unit)
    if (metres === null || metres <= 0) {
      setText(show(value, unit))
      onBad(`“${text}” is not a length - write it like 12'6" or 3.8 m.`)
      return
    }
    if (Math.abs(metres - value) < 0.004) {
      setText(show(value, unit))
      return
    }
    onSet(metres)
  }
  return (
    <label className="insp-length">
      <span className="tb-label">{label}</span>
      <input className="field field--sm mono" value={text} onChange={(event) => setText(event.target.value)} onBlur={set}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} inputMode="decimal" />
      <span className="tb-sub mono">{other(value, unit)}</span>
    </label>
  )
}

function Head({ glyph, kind, title }) {
  return (
    <div className="insp-head">
      {glyph && <RoomGlyph type={glyph} size={22} />}
      <span>
        <span className="tb-label">{kind}</span>
        <strong className="insp-title">{title}</strong>
      </span>
    </div>
  )
}

function Segmented({ label, value, options, onChange }) {
  return (
    <div className="insp-seg" role="radiogroup" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={String(key)} type="button" role="radio" aria-checked={value === key} onClick={() => value !== key && onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  )
}

function RoomPanel({ plan, room, unit, apply, say, select }) {
  const labels = Object.fromEntries(plan.rooms.map((r) => [r.id, r.label]))
  const from = room.entered_from === 'outside' ? 'the road' : labels[room.entered_from]
  const resize = (width, depth) => {
    const fit = E.fitSize(plan, room.id, width, depth)
    if (fit.error) say(fit.error)
    else apply(E.resizeRoom(plan, room.id, fit.rect))
  }
  const rename = (event) => {
    const label = event.target.value.trim()
    if (label && label !== room.label) apply(E.updateRoom(plan, room.id, { label: label.slice(0, 40) }))
  }
  return (
    <>
      <Head glyph={room.type} kind="Room" title={room.label} />
      <label className="insp-field">
        <span className="tb-label">Used as</span>
        <select className="field field--sm" value={room.type} onChange={(event) => apply(E.setRoomType(plan, room.id, event.target.value))}>
          {E.ROOM_TYPES.filter((t) => t.type !== 'parking').map((t) => (
            <option key={t.type} value={t.type}>
              {t.type === 'other' ? 'Other (study, pooja…)' : t.label}
            </option>
          ))}
        </select>
      </label>
      <label className="insp-field">
        <span className="tb-label">Name on the plan</span>
        <input key={room.label} className="field field--sm" defaultValue={room.label} maxLength={40} onBlur={rename}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} />
      </label>
      {room.type === 'bedroom' && (
        <label className="insp-check">
          <input type="checkbox" checked={Boolean(room.master)} onChange={(event) => apply(E.setMaster(plan, room.id, event.target.checked))} />
          Master bedroom
        </label>
      )}
      <div className="insp-pair">
        <LengthField key={`w${room.width}${unit}`} label="Width" value={room.width} unit={unit} onSet={(w) => resize(w, room.depth)} onBad={say} />
        <LengthField key={`d${room.depth}${unit}`} label="Depth" value={room.depth} unit={unit} onSet={(d) => resize(room.width, d)} onBad={say} />
      </div>
      <p className="insp-note">
        Clear inside {(room.size_label || '').replace(' x ', ' × ')} · {formatArea(room.carpet_area ?? room.area)}
        {from ? <> · opens from {from}</> : <> · <span className="insp-warn">no way in yet</span></>}
      </p>
      <button type="button" className="btn btn--red btn--sm" onClick={() => { select(null); apply(E.deleteRoom(plan, room.id)) }}>
        <Trash />
        Delete room
      </button>
    </>
  )
}

function ParkingPanel({ plan, parking, unit, apply, say, select }) {
  const resize = (width, depth) => {
    const fit = E.fitSize(plan, parking.id, width, depth)
    if (fit.error) say(fit.error)
    else apply(E.resizeRoom(plan, parking.id, fit.rect))
  }
  return (
    <>
      <Head glyph="parking" kind="Open parking" title={parking.label} />
      <span className="tb-label">Cars</span>
      <Segmented label="Cars" value={parking.cars} options={[[1, 'One car'], [2, 'Two cars']]}
        onChange={(cars) => apply(E.updateRoom(plan, parking.id, { cars, label: E.parkingLabel(cars) }))} />
      <div className="insp-pair">
        <LengthField key={`w${parking.width}${unit}`} label="Width" value={parking.width} unit={unit} onSet={(w) => resize(w, parking.depth)} onBad={say} />
        <LengthField key={`d${parking.depth}${unit}`} label="Depth" value={parking.depth} unit={unit} onSet={(d) => resize(parking.width, d)} onBad={say} />
      </div>
      <p className="insp-note">A car needs 9'-0" × 16'-5" (2.75 × 5.0 m), open to the road.</p>
      <button type="button" className="btn btn--red btn--sm" onClick={() => { select(null); apply(E.deleteRoom(plan, parking.id)) }}>
        <Trash />
        Delete parking
      </button>
    </>
  )
}

function DoorPanel({ plan, door, unit, apply, say, select }) {
  const labels = Object.fromEntries(plan.rooms.map((r) => [r.id, r.label]))
  const part = E.partOf(plan, door)
  const whole = door.type === 'opening' && part && door.start <= part.s + 0.02 && door.end >= part.e - 0.02
  const outside = door.from === 'outside'
  const title = whole
    ? `${labels[door.room]} | ${labels[door.from]}`
    : outside
      ? `Outside into ${labels[door.room]}`
      : `${labels[door.from]} → ${labels[door.room]}`
  const resize = (width) => {
    const result = E.resizeOpening(plan, 'door', door.id, width)
    if (result.error) say(result.error)
    else apply(result.plan)
  }
  const remove = () => {
    select(null)
    apply(E.deleteOpening(plan, 'door', door.id))
  }
  if (whole) {
    return (
      <>
        <Head kind="Wall taken down" title={title} />
        <p className="insp-note">The two rooms open into each other along {show(door.end - door.start, unit)}.</p>
        <button type="button" className="btn btn--sm" onClick={remove}>
          Build the wall back
        </button>
      </>
    )
  }
  return (
    <>
      <Head kind={door.type === 'opening' ? 'Opening' : door.type === 'entrance' ? 'Main door' : 'Door'} title={title} />
      <Segmented label="Kind of door" value={door.type} options={DOOR_KINDS}
        onChange={(type) => apply(E.updateOpening(plan, 'door', door.id, { type }))} />
      <LengthField key={`w${door.end - door.start}${unit}`} label="Width" value={door.end - door.start} unit={unit} onSet={resize} onBad={say} />
      {door.type !== 'opening' && (
        <div className="insp-buttons">
          <button type="button" className="btn btn--sm" disabled={outside} title={outside ? 'Doors to outside open inwards' : 'Swing into the other room'}
            onClick={() => apply(E.updateOpening(plan, 'door', door.id, { room: door.from, from: door.room }))}>
            <Swap />
            Swing side
          </button>
          <button type="button" className="btn btn--sm" title="Hinge at the other end"
            onClick={() => apply(E.updateOpening(plan, 'door', door.id, { hinge_at_start: door.hinge_at_start === false }))}>
            <Swap />
            Hinge
          </button>
        </div>
      )}
      <button type="button" className="btn btn--red btn--sm" onClick={remove}>
        <Trash />
        Delete {door.type === 'opening' ? 'opening' : 'door'}
      </button>
    </>
  )
}

function WindowPanel({ plan, win, unit, apply, say, select }) {
  const room = plan.rooms.find((r) => r.id === win.room)
  const resize = (width) => {
    const result = E.resizeOpening(plan, 'window', win.id, width)
    if (result.error) say(result.error)
    else apply(result.plan)
  }
  return (
    <>
      <Head kind="Window" title={room ? room.label : 'Window'} />
      <LengthField key={`w${win.end - win.start}${unit}`} label="Width" value={win.end - win.start} unit={unit} onSet={resize} onBad={say} />
      <button type="button" className="btn btn--red btn--sm" onClick={() => { select(null); apply(E.deleteOpening(plan, 'window', win.id)) }}>
        <Trash />
        Delete window
      </button>
    </>
  )
}

function WallPanel({ plan, part, unit, apply, say, select }) {
  const labels = Object.fromEntries(plan.rooms.map((r) => [r.id, r.label]))
  const opening = E.openingOn(plan, part)
  const mid = (part.s + part.e) / 2
  const add = (kind) => {
    const item = kind === 'door' ? E.placeDoor(plan, part, mid) : E.placeWindow(plan, part, mid)
    if (item.error) return say(item.error)
    select({ kind, id: item.id })
    apply(kind === 'door' ? E.addDoor(plan, item) : E.addWindow(plan, item))
  }
  const takeDown = () => {
    const result = E.removeWall(plan, part)
    if (result.error) say(result.error)
    else apply(result.plan)
  }
  return (
    <>
      <Head kind={part.other ? 'Wall between rooms' : 'Outside wall'}
        title={part.other ? `${labels[part.room]} | ${labels[part.other]}` : labels[part.room]} />
      <p className="insp-note">
        {show(part.e - part.s, unit)} long. Drag it to move it - the rooms on both sides change size with it.
      </p>
      {part.other && (
        <button type="button" className="btn btn--sm" onClick={opening ? () => apply(E.deleteOpening(plan, 'door', opening.id)) : takeDown}>
          {opening ? 'Build the wall back' : 'Take the wall down'}
        </button>
      )}
      {!opening && (
        <div className="insp-buttons">
          <button type="button" className="btn btn--sm" onClick={() => add('door')}>
            Add a door
          </button>
          <button type="button" className="btn btn--sm" onClick={() => add('window')}>
            Add a window
          </button>
        </div>
      )}
    </>
  )
}

// The properties of whatever is selected in the editor.
export default function Inspector({ plan, selected, unit, apply, say, select }) {
  const props = { plan, unit, apply, say, select }
  if (selected?.kind === 'room') {
    const room = plan.rooms.find((r) => r.id === selected.id)
    if (room) return <RoomPanel key={room.id} room={room} {...props} />
  }
  if (selected?.kind === 'parking') {
    const parking = E.findItem(plan, selected.id)
    if (parking) return <ParkingPanel key={parking.id} parking={parking} {...props} />
  }
  if (selected?.kind === 'door') {
    const door = plan.doors.find((d) => d.id === selected.id)
    if (door) return <DoorPanel key={door.id} door={door} {...props} />
  }
  if (selected?.kind === 'window') {
    const win = plan.windows.find((w) => w.id === selected.id)
    if (win) return <WindowPanel key={win.id} win={win} {...props} />
  }
  if (selected?.kind === 'wall') {
    return <WallPanel part={selected.part} {...props} />
  }
  return (
    <>
      <Head kind="Nothing selected" title="Edit the plan" />
      <ul className="insp-tips">
        <li>Drag a <b>wall</b> to stretch the rooms either side.</li>
        <li>Drag a <b>room</b> onto open ground, or pull its corners.</li>
        <li><b>Room</b> tool: draw any room, hall or balcony.</li>
        <li><b>Door</b> and <b>Window</b>: click a wall.</li>
        <li><b>Wall</b> tool: take a wall down or put it back.</li>
        <li>Select anything and press <kbd>Del</kbd> to remove it.</li>
      </ul>
    </>
  )
}
