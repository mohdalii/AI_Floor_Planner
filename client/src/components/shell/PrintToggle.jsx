import { useEffect, useState } from 'react'

const KEY = 'floor-planner-print'
const PRINTS = [
  ['white', 'Whiteprint'],
  ['blue', 'Blueprint'],
]

// Whiteprint (ink on paper) or blueprint (white lines on blue). index.html
// sets the starting value before the first paint.
export default function PrintToggle() {
  const [print, setPrint] = useState(() => (document.documentElement.dataset.print === 'blue' ? 'blue' : 'white'))

  useEffect(() => {
    document.documentElement.dataset.print = print
  }, [print])

  const choose = (value) => {
    setPrint(value)
    try {
      localStorage.setItem(KEY, value)
    } catch {
      // storage disabled - the choice lasts until the page reloads
    }
  }

  return (
    <div className="print-toggle" role="radiogroup" aria-label="Print style">
      <span className="print-toggle__label">Print</span>
      {PRINTS.map(([value, label]) => (
        <button key={value} type="button" role="radio" aria-checked={print === value} className="print-toggle__option"
          onClick={() => choose(value)} title={label}>
          <span className={`swatch swatch--${value}`} aria-hidden="true" />
          <span className="print-toggle__text">{label.replace('print', '')}</span>
        </button>
      ))}
    </div>
  )
}
