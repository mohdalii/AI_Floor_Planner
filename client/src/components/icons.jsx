// Small line drawings in the style of plan symbols (furniture seen from above).

const glyphs = {
  bedroom: (
    <>
      <rect x="4" y="3" width="16" height="18" />
      <rect x="6" y="5" width="5" height="3.2" />
      <rect x="13" y="5" width="5" height="3.2" />
      <path d="M4 11h16M14 21l6-6" />
    </>
  ),
  bathroom: (
    <>
      <rect x="7" y="3" width="10" height="4" />
      <ellipse cx="12" cy="14" rx="4.6" ry="6.2" />
      <ellipse cx="12" cy="14.6" rx="2.6" ry="3.8" />
    </>
  ),
  balcony: (
    <>
      <path d="M3 6h18" strokeWidth="2.4" />
      <rect x="3" y="6" width="18" height="13" />
      <path d="M3 16.5h18M6 16.5v2.5M10 16.5v2.5M14 16.5v2.5M18 16.5v2.5" />
    </>
  ),
  storage: (
    <>
      <rect x="4" y="3" width="16" height="18" />
      <path d="M4 8h16M4 13h16M4 18h16" />
    </>
  ),
  living: (
    <>
      <path d="M3 8h18v9h-3v-6H6v6H3z" />
      <path d="M6 11h12" />
      <rect x="9" y="14" width="6" height="5" />
    </>
  ),
  kitchen: (
    <>
      <rect x="3" y="4" width="18" height="8" />
      <circle cx="7.5" cy="8" r="2" />
      <circle cx="12.5" cy="8" r="2" />
      <rect x="15.5" y="5.8" width="3.8" height="4.4" />
      <path d="M3 16h18" strokeDasharray="2 2" />
    </>
  ),
  dining: (
    <>
      <rect x="6" y="8" width="12" height="8" />
      <rect x="7.5" y="4" width="3" height="2.6" />
      <rect x="13.5" y="4" width="3" height="2.6" />
      <rect x="7.5" y="17.4" width="3" height="2.6" />
      <rect x="13.5" y="17.4" width="3" height="2.6" />
    </>
  ),
  family: (
    <>
      <path d="M4 5h3.5v11.5H20V20H4z" />
      <rect x="10.5" y="8" width="5" height="4.5" />
      <path d="M13 3.5h7" strokeWidth="1.8" />
    </>
  ),
  sitout: (
    <>
      <path d="M3 16V4h18v12M3 16h6M15 16h6" />
      <rect x="5.5" y="7" width="4" height="4" />
      <rect x="14.5" y="7" width="4" height="4" />
      <circle cx="12" cy="9" r="1.5" />
      <path d="M9 17.8h6M9 19.8h6" />
    </>
  ),
  parking: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <rect x="8.6" y="8.5" width="6.8" height="7.5" rx="1" />
      <path d="M8.5 6h7" />
    </>
  ),
  passage: (
    <>
      <path d="M3 7h18M3 17h18" />
      <path d="M7 12h10M14 9.5l3 2.5-3 2.5" />
    </>
  ),
  other: (
    <>
      <rect x="4" y="3" width="16" height="18" />
      <rect x="6.5" y="5.5" width="9" height="4.5" />
      <circle cx="11" cy="13.8" r="1.8" />
      <path d="M4 18h5" />
    </>
  ),
  plot: (
    <>
      <rect x="5" y="4" width="14" height="14" strokeDasharray="3 1.5 1 1.5" />
      <path d="M5 21h14M5 19.6v2.8M19 19.6v2.8" />
    </>
  ),
}

export function RoomGlyph({ type, size = 24, className = '' }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="none" stroke="currentColor"
      strokeWidth="1.2" strokeLinejoin="round" aria-hidden="true">
      {glyphs[type] || glyphs.storage}
    </svg>
  )
}

function Icon({ children, size = 16, className = '' }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} className={className} fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="square" aria-hidden="true">
      {children}
    </svg>
  )
}

export function ArrowRight(props) {
  return (
    <Icon {...props}>
      <path d="M2 8h11M9 4l4 4-4 4" />
    </Icon>
  )
}

export function ArrowLeft(props) {
  return (
    <Icon {...props}>
      <path d="M14 8H3M7 4 3 8l4 4" />
    </Icon>
  )
}

export function Check(props) {
  return (
    <Icon {...props}>
      <path d="m3 8.5 3 3 7-7" />
    </Icon>
  )
}

export function Cross(props) {
  return (
    <Icon {...props}>
      <path d="m4 4 8 8M12 4l-8 8" />
    </Icon>
  )
}

export function Download(props) {
  return (
    <Icon {...props}>
      <path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 13.5h11" />
    </Icon>
  )
}

export function Pencil(props) {
  return (
    <Icon {...props}>
      <path d="m10.5 2.5 3 3-8 8H2.5v-3z" />
    </Icon>
  )
}

export function Printer(props) {
  return (
    <Icon {...props}>
      <path d="M4 6V2h8v4M4 11H2V6h12v5h-2M4 9h8v5H4z" />
    </Icon>
  )
}

export function Shuffle(props) {
  return (
    <Icon {...props}>
      <path d="M2 4h3l6 8h3M2 12h3l1.6-2.1M9.4 6.1 11 4h3M12 2l2 2-2 2M12 10l2 2-2 2" />
    </Icon>
  )
}

export function Cube(props) {
  return (
    <Icon {...props}>
      <path d="M8 1.8 13.8 5v6.2L8 14.4 2.2 11.2V5z" strokeLinejoin="round" />
      <path d="M2.2 5 8 8.2 13.8 5M8 8.2v6.2" strokeLinejoin="round" />
    </Icon>
  )
}

// ---------- plan editor tools ----------

export function PointerTool(props) {
  return (
    <Icon {...props}>
      <path d="M3.5 2.5v10l2.8-2.6 2 4.2 1.9-.9-2-4.1h3.8z" strokeLinejoin="round" />
    </Icon>
  )
}

export function RoomTool(props) {
  return (
    <Icon {...props}>
      <path d="M2.5 9.5v-7h11v11h-7" />
      <path d="M4 11v4M2 13h4" />
    </Icon>
  )
}

export function DoorTool(props) {
  return (
    <Icon {...props}>
      <path d="M1.5 13.5h3M13.5 13.5h1M4.5 13.5V3.5" />
      <path d="M4.5 3.5a9 9 0 0 1 9 10" strokeDasharray="1.6 1.4" />
    </Icon>
  )
}

export function WindowTool(props) {
  return (
    <Icon {...props}>
      <path d="M1.5 6.5h3v3h-3M14.5 6.5h-3v3h3" />
      <rect x="4.5" y="6.5" width="7" height="3" />
      <path d="M4.5 8h7" />
    </Icon>
  )
}

export function WallTool(props) {
  return (
    <Icon {...props}>
      <path d="M1.5 6h4.5v4H1.5M14.5 6H10v4h4.5" />
      <path d="M6 8h4" strokeDasharray="1.2 1.2" />
    </Icon>
  )
}

export function Undo(props) {
  return (
    <Icon {...props}>
      <path d="M5.5 3 2.5 6l3 3" />
      <path d="M2.5 6h7a4 4 0 0 1 0 8H7" />
    </Icon>
  )
}

export function Redo(props) {
  return (
    <Icon {...props}>
      <path d="m10.5 3 3 3-3 3" />
      <path d="M13.5 6h-7a4 4 0 0 0 0 8H9" />
    </Icon>
  )
}

export function Trash(props) {
  return (
    <Icon {...props}>
      <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.8 9.5h6.4L12 4M6.8 6.5v5M9.2 6.5v5" />
    </Icon>
  )
}

export function Swap(props) {
  return (
    <Icon {...props}>
      <path d="M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13" />
    </Icon>
  )
}

// revision triangle used for redlines
export function RevTriangle({ n, size = 22, className = '' }) {
  return (
    <svg viewBox="0 0 22 20" width={size} height={(size * 20) / 22} className={className} aria-hidden="true">
      <path d="M11 1.5 20.5 18.5h-19z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <text x="11" y="14.6" textAnchor="middle" fontSize="9" fontWeight="600" fill="currentColor" fontFamily="var(--font-mono)">
        {n}
      </text>
    </svg>
  )
}
