const COLUMNS = ['1', '2', '3', '4', '5', '6']
const ROWS = ['A', 'B', 'C', 'D']

// grid-reference zones in the sheet margin, as on a printed drawing sheet
export default function Zones() {
  return (
    <div className="zones" aria-hidden="true">
      {['top', 'bottom'].map((side) => (
        <div key={side} className={`zones__band zones__band--${side}`}>
          {COLUMNS.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      ))}
      {['left', 'right'].map((side) => (
        <div key={side} className={`zones__band zones__band--${side}`}>
          {ROWS.map((r) => (
            <span key={r}>{r}</span>
          ))}
        </div>
      ))}
    </div>
  )
}
