import { useId } from 'react'
import { feetInches, formatArea } from '../../utils/format'
import { chainBreaks, cloudPath, entryDoor, labelLayout } from './geometry'
import './drawing.css'

// floor finishes drawn as hatches, the way presentation drawings do
const HATCH = { bathroom: 'tile', kitchen: 'tile-lg', balcony: 'deck', storage: 'dots', sitout: 'paving' }

// a car seen from above, 1.8 m x 4.4 m, nose to the road
function Car({ cx, cy, Y }) {
  const top = Y(cy + 2.2)
  return (
    <g className="car">
      <rect x={cx - 0.9} y={top} width={1.8} height={4.4} rx={0.35} />
      <rect className="car__cabin" x={cx - 0.72} y={Y(cy + 1.05)} width={1.44} height={1.9} rx={0.12} />
      <line x1={cx - 0.7} x2={cx + 0.7} y1={Y(cy - 0.85)} y2={Y(cy - 0.85)} />
    </g>
  )
}

function OpenGround({ space, uid, Y }) {
  const { x, y, width: w, depth: h } = space
  const parking = space.type === 'parking'
  const cars = Math.max(space.cars || 1, 1)
  const label = parking ? 'CAR PARKING' : space.front ? 'FRONT YARD' : 'OPEN'
  const size = Math.max(0.12, Math.min(0.24, (w * 0.8) / label.length / 0.66, h * 0.3))
  return (
    <g className={`ground ground--${space.type}`}>
      <rect className="ground__fill" x={x} y={Y(y + h)} width={w} height={h} fill={`url(#${uid}-${parking ? 'cross' : 'yard'})`} />
      {parking &&
        Array.from({ length: cars }, (_, k) => <Car key={k} cx={x + (w * (k + 0.5)) / cars} cy={y + Math.min(h, 5.5) / 2 + 0.05} Y={Y} />)}
      {Math.min(w, h) > 0.8 && (
        <text className="ground__label" x={x + w / 2} y={Y(parking ? y + 0.3 : y + h / 2)} fontSize={size}
          strokeWidth={size * 0.3} textAnchor="middle" dominantBaseline="middle">
          {label}
        </text>
      )}
    </g>
  )
}

function Door({ door, Y }) {
  const [hx, hy] = door.hinge
  const [lx, ly] = door.leaf
  const r = door.width
  const a0 = (door.swing[0] * Math.PI) / 180
  const a1 = (door.swing[1] * Math.PI) / 180
  const start = [hx + r * Math.cos(a0), hy + r * Math.sin(a0)]
  const end = [hx + r * Math.cos(a1), hy + r * Math.sin(a1)]
  // the swing runs anticlockwise from swing[0] to swing[1] - SVG sweep flag 0
  return (
    <g className={`door door--${door.type}`}>
      <line className="door__leaf" x1={hx} y1={Y(hy)} x2={lx} y2={Y(ly)} />
      <path className="door__swing" pathLength="1" d={`M ${start[0]} ${Y(start[1])} A ${r} ${r} 0 0 0 ${end[0]} ${Y(end[1])}`} />
    </g>
  )
}

function RoomLabel({ room, Y }) {
  const { name, sizeText, size, small, showSize, vertical, cx, cy } = labelLayout(room)
  const x = cx
  const y = Y(cy)
  // the halo (a paper-coloured stroke behind the glyphs) keeps labels legible
  // over hatching and door swings
  return (
    <g className={`room-label room-label--${room.type}`} transform={vertical ? `rotate(-90 ${x} ${y})` : undefined}>
      <text className="room-label__name" x={x} y={showSize ? y - small * 0.62 : y} fontSize={size} strokeWidth={size * 0.32}
        textAnchor="middle" dominantBaseline="middle">
        {name}
      </text>
      {showSize && (
        <text className="room-label__size" x={x} y={y + size * 0.66} fontSize={small} strokeWidth={small * 0.4}
          textAnchor="middle" dominantBaseline="middle">
          {sizeText}
        </text>
      )}
    </g>
  )
}

function Tick({ x, y }) {
  return <line className="tick" x1={x - 0.09} y1={y + 0.09} x2={x + 0.09} y2={y - 0.09} />
}

// a horizontal string of dimensions at screen height `sy`
function HorizontalDims({ breaks, sy, from, overall, label }) {
  const first = breaks[0]
  const last = breaks[breaks.length - 1]
  return (
    <g>
      <line x1={first - 0.15} y1={sy} x2={last + 0.15} y2={sy} />
      {breaks.map((b) => (
        <g key={b}>
          <line className="ext" x1={b} y1={from} x2={b} y2={sy - 0.12} />
          <Tick x={b} y={sy} />
        </g>
      ))}
      {overall ? (
        <text x={(first + last) / 2} y={sy - 0.11} fontSize={0.2} textAnchor="middle">{label}</text>
      ) : (
        breaks.slice(1).map((b, i) =>
          b - breaks[i] >= 0.85 ? (
            <text key={b} x={(b + breaks[i]) / 2} y={sy - 0.09} fontSize={0.165} textAnchor="middle">
              {feetInches(b - breaks[i])}
            </text>
          ) : null,
        )
      )}
    </g>
  )
}

// a vertical string at screen x `sx`; breaks are plan y values
function VerticalDims({ breaks, sx, from, overall, label, Y }) {
  const first = breaks[0]
  const last = breaks[breaks.length - 1]
  const text = (y, content, size) => (
    <text x={sx - 0.1} y={y} fontSize={size} textAnchor="middle" transform={`rotate(-90 ${sx - 0.1} ${y})`}>
      {content}
    </text>
  )
  return (
    <g>
      <line x1={sx} y1={Y(first) + 0.15} x2={sx} y2={Y(last) - 0.15} />
      {breaks.map((b) => (
        <g key={b}>
          <line className="ext" x1={from} y1={Y(b)} x2={sx - 0.12} y2={Y(b)} />
          <Tick x={sx} y={Y(b)} />
        </g>
      ))}
      {overall
        ? text(Y((first + last) / 2), label, 0.2)
        : breaks.slice(1).map((b, i) =>
            b - breaks[i] >= 0.85 ? <g key={b}>{text(Y((b + breaks[i]) / 2), feetInches(b - breaks[i]), 0.165)}</g> : null,
          )}
    </g>
  )
}

function Dimensions({ rooms, W, D, Y }) {
  const top = chainBreaks(rooms, 'top', W, D)
  const left = chainBreaks(rooms, 'left', W, D)
  return (
    <g className="dims">
      {top.length > 2 && <HorizontalDims breaks={top} sy={-0.5} from={-0.1} />}
      <HorizontalDims breaks={[0, W]} sy={-1.0} from={-0.1} overall label={`${W.toFixed(2)} m (${feetInches(W)})`} />
      {left.length > 2 && <VerticalDims breaks={left} sx={-0.5} from={-0.1} Y={Y} />}
      <VerticalDims breaks={[0, D]} sx={-1.0} from={-0.1} overall label={`${D.toFixed(2)} m (${feetInches(D)})`} Y={Y} />
    </g>
  )
}

function Entry({ door, Y }) {
  const x = (door.start + door.end) / 2
  return (
    <g className="entry">
      <line x1={x} y1={Y(-1.0)} x2={x} y2={Y(-0.36)} />
      <path d={`M ${x - 0.11} ${Y(-0.46)} L ${x} ${Y(-0.2)} L ${x + 0.11} ${Y(-0.46)} Z`} />
      <text x={x} y={Y(-1.27)} fontSize={0.2} textAnchor="middle">ENTRY</text>
    </g>
  )
}

function Road({ x0, x1, y, Y }) {
  return (
    <g className="road">
      <line x1={x0} x2={x1} y1={Y(y)} y2={Y(y)} />
      <line className="road__centre" x1={x0} x2={x1} y1={Y(y - 0.32)} y2={Y(y - 0.32)} />
      <text x={x0 + 0.05} y={Y(y + 0.13)} fontSize={0.16}>ROAD</text>
    </g>
  )
}

function ScaleBar({ right, y, Y, metres }) {
  const left = right - metres
  const marks = metres <= 3 ? [0, 1, 2, 3] : [0, 1, 2, 5]
  return (
    <g className="scale" aria-hidden="true">
      {Array.from({ length: metres }, (_, i) => (
        <rect key={i} className={i % 2 ? 'scale__empty' : 'scale__fill'} x={left + i} y={Y(y)} width={1} height={0.1} />
      ))}
      {marks.filter((m) => m <= metres).map((m) => (
        <text key={m} x={left + m} y={Y(y - 0.34)} fontSize={0.15} textAnchor="middle">
          {m}
        </text>
      ))}
      <text x={right + 0.16} y={Y(y - 0.34)} fontSize={0.15}>m</text>
    </g>
  )
}

function Redline({ redline, rects, active, Y }) {
  const screen = rects.map(([x, y, w, h]) => [x, Y(y + h), x + w, Y(y)])
  const [, ty, tx] = screen[0]
  return (
    <g className={`redline${active ? ' is-active' : ''}`}>
      {screen.map(([x0, y0, x1, y1], i) => (
        <path key={i} className="cloud" pathLength="1" d={cloudPath(x0, y0, x1, y1)} />
      ))}
      <g className="rev-tag">
        <polygon points={`${tx},${ty - 0.34} ${tx - 0.31},${ty + 0.2} ${tx + 0.31},${ty + 0.2}`} />
        <text x={tx} y={ty + 0.05} fontSize={0.24} textAnchor="middle" dominantBaseline="middle">
          {redline.n}
        </text>
      </g>
    </g>
  )
}

export default function PlanDrawing({
  plan,
  mode = 'full',
  animate = false,
  activeRoom = null,
  onRoomHover,
  redlines = [],
  activeRedline = null,
  keynotes = [],
  activeKeynote = null,
  className = '',
  // for the plan editor: the svg element, its pointer handlers, room around
  // the plan to draw in, and a layer drawn on top ((Y) => svg in plan units)
  svgRef = null,
  svgProps = {},
  margin = 0,
  children = null,
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const full = mode === 'full'
  const { width: W, depth: D } = plan.building
  const rooms = plan.rooms || []
  const ground = plan.open_spaces || []
  const walls = plan.walls || []
  const doors = (plan.doors || []).filter((door) => door.type !== 'opening')
  const windows = plan.windows || []
  const site = plan.site && (plan.site.x > 0.01 || plan.site.y > 0.01) ? plan.site : null
  const entrance = entryDoor(plan)
  const interactive = Boolean(onRoomHover)
  const Y = (y) => D - y
  const front = site ? -site.y : 0

  // extents in plan coordinates
  const pad = full ? 0.6 : 0.3
  let minX = full ? -1.5 : -pad
  let maxX = W + pad
  let minY = full ? front - 2.65 : -pad
  let maxY = D + (full ? 1.5 : pad)
  if (site) {
    minX = Math.min(minX, -site.x - 0.3)
    maxX = Math.max(maxX, site.width - site.x + 0.3)
    minY = Math.min(minY, -site.y - 0.3)
    maxY = Math.max(maxY, site.depth - site.y + 0.3)
  }
  minX -= margin
  maxX += margin
  minY -= margin
  maxY += margin
  for (const { at } of keynotes) {
    minX = Math.min(minX, at[0] - 0.45)
    maxX = Math.max(maxX, at[0] + 0.45)
    minY = Math.min(minY, at[1] - 0.45)
    maxY = Math.max(maxY, at[1] + 0.45)
  }

  const roomById = Object.fromEntries(rooms.map((room) => [room.id, room]))
  const cloudRects = (redline) =>
    redline.whole
      ? [[-0.32, -0.32, W + 0.64, D + 0.64]]
      : redline.rooms.map((id) => roomById[id]).filter(Boolean).map((r) => [r.x + 0.06, r.y + 0.06, r.width - 0.12, r.depth - 0.12])
  const metres = W >= 7 ? 5 : 3

  const label = `${plan.title || 'Floor'} plan, ${W.toFixed(2)} by ${D.toFixed(2)} metres${rooms.length ? `, ${rooms.length} rooms` : ''}`

  return (
    <svg
      ref={svgRef}
      viewBox={`${minX} ${Y(maxY)} ${maxX - minX} ${maxY - minY}`}
      className={`plan plan--${mode}${animate ? ' plan--plot' : ''} ${className}`}
      role={interactive ? 'group' : 'img'}
      aria-label={label}
      {...svgProps}
    >
      <defs>
        <pattern id={`${uid}-tile`} width="0.3" height="0.3" patternUnits="userSpaceOnUse">
          <path className="hatch-line" d="M 0.3 0 V 0.3 H 0" />
        </pattern>
        <pattern id={`${uid}-tile-lg`} width="0.45" height="0.45" patternUnits="userSpaceOnUse">
          <path className="hatch-line" d="M 0.45 0 V 0.45 H 0" />
        </pattern>
        <pattern id={`${uid}-deck`} width="0.16" height="0.16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path className="hatch-line" d="M 0 0 V 0.16" />
        </pattern>
        <pattern id={`${uid}-paving`} width="0.6" height="0.3" patternUnits="userSpaceOnUse">
          <path className="hatch-line" d="M 0 0.3 H 0.6 M 0 0.15 H 0.6 M 0.15 0 V 0.15 M 0.45 0.15 V 0.3" />
        </pattern>
        <pattern id={`${uid}-yard`} width="0.35" height="0.35" patternUnits="userSpaceOnUse">
          <circle className="hatch-dot" cx="0.175" cy="0.175" r="0.022" />
        </pattern>
        <pattern id={`${uid}-cross`} width="0.5" height="0.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path className="hatch-line" d="M 0 0 V 0.5 M 0 0 H 0.5" />
        </pattern>
        <pattern id={`${uid}-dots`} width="0.22" height="0.22" patternUnits="userSpaceOnUse">
          <circle className="hatch-dot" cx="0.11" cy="0.11" r="0.018" />
        </pattern>
      </defs>

      {site && (
        <g className="site">
          <rect x={-site.x} y={Y(site.depth - site.y)} width={site.width} height={site.depth} />
          {full && (
            <text x={-site.x + 0.15} y={Y(site.depth - site.y - 0.34)} fontSize={0.19}>
              PLOT {site.width.toFixed(2)} × {site.depth.toFixed(2)} m
            </text>
          )}
        </g>
      )}

      {ground.length > 0 && (
        <g className="plan-ground">
          <rect className="plot-line" x={0} y={Y(D)} width={W} height={D} />
          {ground.map((space) => (
            <OpenGround key={space.id} space={space} uid={uid} Y={Y} />
          ))}
        </g>
      )}

      <g className="plan-floors">
        {rooms.length === 0 && <rect className="room__floor" x={0} y={0} width={W} height={D} />}
        {rooms.map((room) => {
          const box = { x: room.x, y: Y(room.y + room.depth), width: room.width, height: room.depth }
          const hatch = HATCH[room.type]
          return (
            <g key={room.id} className={`room room--${room.type}${activeRoom === room.id ? ' is-active' : ''}`} data-room={room.id}>
              <rect className="room__floor" {...box} />
              {hatch && <rect className="room__hatch" {...box} fill={`url(#${uid}-${hatch})`} />}
              {interactive && (
                <rect
                  className="room__hit"
                  {...box}
                  tabIndex={0}
                  aria-label={`${room.label}, ${room.size_label || ''}, ${formatArea(room.carpet_area || room.area)}`}
                  onMouseEnter={() => onRoomHover(room.id)}
                  onMouseLeave={() => onRoomHover(null)}
                  onFocus={() => onRoomHover(room.id)}
                  onBlur={() => onRoomHover(null)}
                />
              )}
            </g>
          )
        })}
      </g>

      {animate && (
        <g className="construct" aria-hidden="true">
          {(rooms.length ? rooms : [{ id: 'outline', x: 0, y: 0, width: W, depth: D }]).map((room, i) => (
            <rect key={room.id} pathLength="1" x={room.x} y={Y(room.y + room.depth)} width={room.width} height={room.depth}
              style={{ '--i': i }} />
          ))}
        </g>
      )}

      <g className="plan-walls">
        {walls.map((wall, i) => {
          const [x, y, w, h] = wall.rect
          const kind = wall.kind === 'railing' ? 'railing' : `wall wall--${wall.kind}`
          return (
            <rect key={i} className={`${kind} ${w >= h ? 'is-h' : 'is-v'}`} x={x} y={Y(y + h)} width={w} height={h}
              style={animate ? { '--i': i } : undefined} />
          )
        })}
      </g>

      <g className="plan-openings">
        {windows.map((win, i) => {
          const [x, y, w, h] = win.rect
          return (
            <g key={i} className="window">
              <rect x={x} y={Y(y + h)} width={w} height={h} />
              {win.orientation === 'h' ? (
                <line x1={x} x2={x + w} y1={Y(y + h / 2)} y2={Y(y + h / 2)} />
              ) : (
                <line x1={x + w / 2} x2={x + w / 2} y1={Y(y)} y2={Y(y + h)} />
              )}
            </g>
          )
        })}
        {doors.map((door, i) => (
          <Door key={i} door={door} Y={Y} />
        ))}
      </g>

      {full && rooms.map((room) => <RoomLabel key={room.id} room={room} Y={Y} />)}

      {/* a highlighter pass over the active room, on top so it tints the
          labels' halos too */}
      {roomById[activeRoom] && (
        <rect className="plan-marker" x={roomById[activeRoom].x} y={Y(roomById[activeRoom].y + roomById[activeRoom].depth)}
          width={roomById[activeRoom].width} height={roomById[activeRoom].depth} />
      )}
      {full && <Dimensions rooms={[...rooms, ...ground]} W={W} D={D} Y={Y} />}
      {full && entrance && <Entry door={entrance} Y={Y} />}
      {full && <Road x0={minX + 0.15} x1={maxX - 0.15} y={front - 1.6} Y={Y} />}
      {full && <ScaleBar right={W} y={front - 2.12} Y={Y} metres={metres} />}

      {redlines.length > 0 && (
        <g className="redlines">
          {redlines.map((redline) => {
            const rects = cloudRects(redline)
            return rects.length ? (
              <Redline key={redline.id} redline={redline} rects={rects} active={activeRedline === redline.id} Y={Y} />
            ) : null
          })}
        </g>
      )}

      {typeof children === 'function' ? children(Y) : children}

      {keynotes.map((note, i) => (
        <g key={note.n} transform={`translate(${note.at[0]} ${Y(note.at[1])})`}>
          <g className={`keynote${activeKeynote === note.n ? ' is-active' : ''}`} style={{ '--i': i }}>
            <circle r="0.3" />
            <text fontSize="0.3" textAnchor="middle" dominantBaseline="central">
              {note.n}
            </text>
          </g>
        </g>
      ))}
    </svg>
  )
}
