import { feetInches } from '../../utils/format'
import { box, findItem, handlePoints, ROOM_TYPES } from './editing'

const TYPE_LABEL = Object.fromEntries(ROOM_TYPES.map(({ type, label }) => [type, label]))

// where a door's leaf and swing go, for doors not drawn by the server yet
function doorGeometry(plan, door) {
  const room = findItem(plan, door.room)
  const [x0, y0, x1, y1] = box(room)
  const side = door.orientation === 'v' ? ((x0 + x1) / 2 > door.position ? 1 : -1) : (y0 + y1) / 2 > door.position ? 1 : -1
  const w = door.end - door.start
  const [h, o] = door.hinge_at_start === false ? [door.end, door.start] : [door.start, door.end]
  if (door.orientation === 'v') {
    return { hinge: [door.position, h], leaf: [door.position + side * w, h], closed: [door.position, o], w }
  }
  return { hinge: [h, door.position], leaf: [h, door.position + side * w], closed: [o, door.position], w }
}

// the plan-units extent of a door or window across its wall line
function band(item, Y) {
  const t = 0.17
  if (item.rect) {
    const [x, y, w, h] = item.rect
    return { x: x - 0.04, y: Y(y + h) - 0.04, width: w + 0.08, height: h + 0.08 }
  }
  return item.orientation === 'v'
    ? { x: item.position - t, y: Y(item.end), width: 2 * t, height: item.end - item.start }
    : { x: item.start, y: Y(item.position + t), width: item.end - item.start, height: 2 * t }
}

function Door({ plan, door, Y, className }) {
  if (door.type === 'opening') {
    return <rect className={className} {...band(door, Y)} />
  }
  const { hinge, leaf, closed, w } = doorGeometry(plan, door)
  // plan anticlockwise (y up) is clockwise on screen: SVG sweep flag 0
  const cross = (leaf[0] - hinge[0]) * (closed[1] - hinge[1]) - (leaf[1] - hinge[1]) * (closed[0] - hinge[0])
  return (
    <g className={className}>
      <rect {...band(door, Y)} />
      <line x1={hinge[0]} y1={Y(hinge[1])} x2={leaf[0]} y2={Y(leaf[1])} />
      <path d={`M ${leaf[0]} ${Y(leaf[1])} A ${w} ${w} 0 0 ${cross > 0 ? 0 : 1} ${closed[0]} ${Y(closed[1])}`} />
    </g>
  )
}

// a label that fits the width it is given
function Label({ x, y, size: wanted, width, lines }) {
  const longest = Math.max(...lines.map((line) => line.length), 1)
  const size = Math.max(Math.min(wanted, (width * 0.9) / (longest * 0.62)), wanted * 0.55)
  return (
    <text className="edit-label" x={x} y={y} fontSize={size} strokeWidth={size * 0.35} textAnchor="middle">
      {lines.map((text, i) => (
        <tspan key={i} x={x} dy={i === 0 ? `${-(lines.length - 1) * 0.6}em` : '1.2em'}>
          {text}
        </tspan>
      ))}
    </text>
  )
}

// What the editor draws over the plan: openings with no door (dashed), the
// thing under the pointer, the selection with its handles, the door or
// window about to be placed, and rooms being dragged.
export default function EditLayer({ plan, Y, px, tool, selected, hover, drag, preview }) {
  const line = (o, c, s, e) => (o === 'v' ? { x1: c, x2: c, y1: Y(s), y2: Y(e) } : { x1: s, x2: e, y1: Y(c), y2: Y(c) })
  const rect = ([x0, y0, x1, y1]) => ({ x: x0, y: Y(y1), width: x1 - x0, height: y1 - y0 })
  const hit = hover?.hit
  const dragging = Boolean(drag?.moved)
  const text = px(12)
  const item = (sel) =>
    sel?.kind === 'door' ? plan.doors.find((d) => d.id === sel.id) : sel?.kind === 'window' ? plan.windows.find((w) => w.id === sel.id) : null

  const selectedBox = (selected?.kind === 'room' || selected?.kind === 'parking') && findItem(plan, selected.id)
  const hoverItem = item(hit)
  const selectedItem = item(selected)

  return (
    <g className={`edit-layer edit-layer--${tool}`}>
      <g className="edit-openings">
        {plan.doors
          .filter((d) => d.type === 'opening')
          .map((d) => (
            <line key={d.id} {...line(d.orientation, d.position, d.start, d.end)} />
          ))}
      </g>

      {!dragging && hit?.kind === 'wall' && <line className="edit-hover-wall" {...line(hit.part.o, hit.part.c, hit.part.s, hit.part.e)} />}
      {!dragging && tool === 'select' && (hit?.kind === 'room' || hit?.kind === 'parking') && hit.id !== selected?.id && (
        <rect className="edit-hover-room" {...rect(box(findItem(plan, hit.id)))} />
      )}
      {!dragging && hoverItem && hoverItem.id !== selectedItem?.id &&
        (hit.kind === 'door' ? <Door plan={plan} door={hoverItem} Y={Y} className="edit-hover-item" /> : <rect className="edit-hover-item" {...band(hoverItem, Y)} />)}

      {selectedBox && !(dragging && (drag.type === 'move' || drag.type === 'resize')) && (
        <g className="edit-selected">
          <rect {...rect(box(selectedBox))} />
          {!dragging &&
            handlePoints(box(selectedBox)).map(([name, x, y]) => (
              <rect key={name} className="edit-handle" x={x - px(4.5)} y={Y(y) - px(4.5)} width={px(9)} height={px(9)} />
            ))}
        </g>
      )}
      {selected?.kind === 'wall' && !dragging && (
        <line className="edit-selected-wall" {...line(selected.part.o, selected.part.c, selected.part.s, selected.part.e)} />
      )}
      {selectedItem && !(dragging && drag.type === 'slide') &&
        (selected.kind === 'door' ? <Door plan={plan} door={selectedItem} Y={Y} className="edit-selected-item" /> : (
          <rect className="edit-selected-item" {...band(selectedItem, Y)} />
        ))}

      {!dragging && hover?.ghost?.room && (
        tool === 'door' ? (
          <Door plan={plan} door={hover.ghost} Y={Y} className={`edit-ghost${hover.ghost.error ? ' is-bad' : ''}`} />
        ) : (
          <rect className={`edit-ghost${hover.ghost.error ? ' is-bad' : ''}`} {...band(hover.ghost, Y)} />
        )
      )}
      {tool === 'room' && !dragging && hover?.p && (
        <g className="edit-cross">
          <line x1={hover.p[0] - px(9)} x2={hover.p[0] + px(9)} y1={Y(hover.p[1])} y2={Y(hover.p[1])} />
          <line x1={hover.p[0]} x2={hover.p[0]} y1={Y(hover.p[1]) - px(9)} y2={Y(hover.p[1]) + px(9)} />
        </g>
      )}

      {preview?.rooms?.map((r) => {
        const [x0, y0, x1, y1] = box(r)
        return (
          <g key={r.id} className={`edit-preview${preview.bad ? ' is-bad' : ''}`}>
            <rect {...rect([x0, y0, x1, y1])} />
            <Label x={(x0 + x1) / 2} y={Y((y0 + y1) / 2)} size={text} width={x1 - x0}
              lines={[r.label.toUpperCase(), `${feetInches(x1 - x0)} × ${feetInches(y1 - y0)}`]} />
          </g>
        )
      })}
      {preview?.line && <line className="edit-selected-wall" {...line(...preview.line)} />}
      {preview?.draw && (
        <g className={`edit-draw${preview.bad ? ' is-bad' : ''}`}>
          <rect {...rect(preview.draw)} />
          <Label x={(preview.draw[0] + preview.draw[2]) / 2} y={Y((preview.draw[1] + preview.draw[3]) / 2)} size={text}
            width={preview.draw[2] - preview.draw[0]}
            lines={[(TYPE_LABEL[preview.type] || 'Room').toUpperCase(),
              `${feetInches(preview.draw[2] - preview.draw[0])} × ${feetInches(preview.draw[3] - preview.draw[1])}`]} />
        </g>
      )}
      {preview?.opening &&
        (preview.kind === 'door' ? (
          <Door plan={plan} door={preview.opening} Y={Y} className={`edit-ghost${preview.bad ? ' is-bad' : ''}`} />
        ) : (
          <rect className={`edit-ghost${preview.bad ? ' is-bad' : ''}`} {...band(preview.opening, Y)} />
        ))}
    </g>
  )
}
