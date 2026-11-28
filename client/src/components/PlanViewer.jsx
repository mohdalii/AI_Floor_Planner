import { ROOM_FILL, feetInches } from '../utils/format'

const INK = '#1c1917'

// Plans use metres with y pointing away from the road (entrance at y = 0).
// SVG y points down, so every y is flipped with Y().

// bold capitals run about 0.7 em per character
function fitText(text, span, across, max) {
  const byLength = (span * 0.86) / Math.max(text.length, 1) / 0.7
  return Math.max(0.09, Math.min(max, byLength, across * 0.3))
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
    <g stroke={INK} fill="none">
      <line x1={hx} y1={Y(hy)} x2={lx} y2={Y(ly)} strokeWidth={door.type === 'entrance' ? 0.05 : 0.035} />
      <path d={`M ${start[0]} ${Y(start[1])} A ${r} ${r} 0 0 0 ${end[0]} ${Y(end[1])}`} strokeWidth={0.018} />
    </g>
  )
}

function RoomLabel({ room, Y }) {
  const [cx0, cy0, cx1, cy1] = room.clear
  const w = cx1 - cx0
  const h = cy1 - cy0
  const x = (cx0 + cx1) / 2
  const y = Y((cy0 + cy1) / 2)
  const label = room.label.toUpperCase()
  const vertical = w < 1.3 && h > w * 1.6
  const span = vertical ? h : w
  const across = vertical ? w : h
  const size = fitText(label, span, across, 0.3)
  const showSize = room.type !== 'passage' && across > 1.0 && span > 1.0
  const small = Math.min(size * 0.72, 0.2)
  return (
    <g transform={vertical ? `rotate(-90 ${x} ${y})` : undefined} pointerEvents="none">
      <text x={x} y={showSize ? y - small * 0.6 : y} textAnchor="middle" dominantBaseline="middle"
        fontSize={size} fontWeight="700" fill={INK}>
        {label}
      </text>
      {showSize && (
        <text x={x} y={y + size * 0.7} textAnchor="middle" dominantBaseline="middle" fontSize={small} fill="#57534e">
          {room.size_label}
        </text>
      )}
    </g>
  )
}

function Dimensions({ W, D, Y }) {
  const tick = 0.12
  const top = D + 0.7
  const left = -0.7
  return (
    <g stroke="#57534e" strokeWidth={0.02} fill="#44403c" pointerEvents="none">
      <line x1={0} y1={Y(D + 0.1)} x2={0} y2={Y(top + 0.15)} />
      <line x1={W} y1={Y(D + 0.1)} x2={W} y2={Y(top + 0.15)} />
      <line x1={0} y1={Y(top)} x2={W} y2={Y(top)} />
      <line x1={-tick} y1={Y(top - tick)} x2={tick} y2={Y(top + tick)} strokeWidth={0.04} />
      <line x1={W - tick} y1={Y(top - tick)} x2={W + tick} y2={Y(top + tick)} strokeWidth={0.04} />
      <text x={W / 2} y={Y(top + 0.2)} textAnchor="middle" fontSize={0.24} stroke="none">
        {W.toFixed(2)} m ({feetInches(W)})
      </text>

      <line x1={-0.1} y1={Y(0)} x2={left - 0.15} y2={Y(0)} />
      <line x1={-0.1} y1={Y(D)} x2={left - 0.15} y2={Y(D)} />
      <line x1={left} y1={Y(0)} x2={left} y2={Y(D)} />
      <line x1={left - tick} y1={Y(-tick)} x2={left + tick} y2={Y(tick)} strokeWidth={0.04} />
      <line x1={left - tick} y1={Y(D - tick)} x2={left + tick} y2={Y(D + tick)} strokeWidth={0.04} />
      <text x={left - 0.2} y={Y(D / 2)} textAnchor="middle" fontSize={0.24} stroke="none"
        transform={`rotate(-90 ${left - 0.2} ${Y(D / 2)})`}>
        {D.toFixed(2)} m ({feetInches(D)})
      </text>
    </g>
  )
}

function Entrance({ door, Y }) {
  const x = (door.start + door.end) / 2
  return (
    <g pointerEvents="none">
      <line x1={x} y1={Y(-1.0)} x2={x} y2={Y(-0.32)} stroke={INK} strokeWidth={0.03} />
      <path d={`M ${x - 0.1} ${Y(-0.42)} L ${x} ${Y(-0.2)} L ${x + 0.1} ${Y(-0.42)} Z`} fill={INK} />
      <text x={x} y={Y(-1.25)} textAnchor="middle" fontSize={0.22} fontWeight="700" fill={INK}>
        ENTRY
      </text>
    </g>
  )
}

export default function PlanViewer({
  plan,
  activeRoom = null,
  onRoomHover,
  showLabels = true,
  showDimensions = true,
  className = '',
}) {
  const { width: W, depth: D } = plan.building
  const site = plan.site && (plan.site.x > 0.01 || plan.site.y > 0.01) ? plan.site : null
  const Y = (y) => D - y
  const entrance = plan.doors.find((d) => d.type === 'entrance')

  let minX = showDimensions ? -1.25 : -0.2
  let maxX = W + (showDimensions ? 0.5 : 0.2)
  let minY = entrance ? -1.5 : -0.2
  let maxY = D + (showDimensions ? 1.15 : 0.2)
  if (site) {
    minX = Math.min(minX, -site.x - 0.3)
    minY = Math.min(minY, -site.y - 0.3)
    maxX = Math.max(maxX, site.width - site.x + 0.3)
    maxY = Math.max(maxY, site.depth - site.y + 0.3)
  }

  return (
    <svg
      viewBox={`${minX} ${Y(maxY)} ${maxX - minX} ${maxY - minY}`}
      className={className}
      role="img"
      aria-label={`${plan.title || 'Floor'} plan, ${W.toFixed(2)} by ${D.toFixed(2)} metres`}
      fontFamily="Segoe UI, system-ui, sans-serif"
    >
      {site && (
        <g pointerEvents="none">
          <rect x={-site.x} y={Y(site.depth - site.y)} width={site.width} height={site.depth}
            fill="#f5f5f0" stroke="#a8a29e" strokeWidth={0.03} strokeDasharray="0.35 0.12 0.06 0.12" />
          <text x={-site.x + 0.15} y={Y(site.depth - site.y - 0.3)} fontSize={0.2} fill="#78716c">
            PLOT {site.width.toFixed(2)} m x {site.depth.toFixed(2)} m
          </text>
        </g>
      )}

      {plan.rooms.map((room) => (
        <rect
          key={room.id}
          x={room.x}
          y={Y(room.y + room.depth)}
          width={room.width}
          height={room.depth}
          fill={activeRoom === room.id ? '#ccfbf1' : ROOM_FILL[room.type] || '#fff'}
          onMouseEnter={onRoomHover ? () => onRoomHover(room.id) : undefined}
          onMouseLeave={onRoomHover ? () => onRoomHover(null) : undefined}
        />
      ))}

      {plan.walls.map((wall, i) => {
        const [x, y, w, h] = wall.rect
        return wall.kind === 'railing' ? (
          <rect key={i} x={x} y={Y(y + h)} width={w} height={h} fill="#fff" stroke={INK} strokeWidth={0.02} pointerEvents="none" />
        ) : (
          <rect key={i} x={x} y={Y(y + h)} width={w} height={h} fill={INK} pointerEvents="none" />
        )
      })}

      {plan.windows.map((win, i) => {
        const [x, y, w, h] = win.rect
        const horizontal = win.orientation === 'h'
        return (
          <g key={i} stroke={INK} pointerEvents="none">
            <rect x={x} y={Y(y + h)} width={w} height={h} fill="#fff" strokeWidth={0.02} />
            {horizontal ? (
              <line x1={x} x2={x + w} y1={Y(y + h / 2)} y2={Y(y + h / 2)} strokeWidth={0.015} />
            ) : (
              <line x1={x + w / 2} x2={x + w / 2} y1={Y(y)} y2={Y(y + h)} strokeWidth={0.015} />
            )}
          </g>
        )
      })}

      <g pointerEvents="none">
        {plan.doors
          .filter((door) => door.type !== 'opening')
          .map((door, i) => (
            <Door key={i} door={door} Y={Y} />
          ))}
      </g>

      {showLabels && plan.rooms.map((room) => <RoomLabel key={room.id} room={room} Y={Y} />)}
      {showDimensions && <Dimensions W={W} D={D} Y={Y} />}
      {entrance && <Entrance door={entrance} Y={Y} />}
    </svg>
  )
}
