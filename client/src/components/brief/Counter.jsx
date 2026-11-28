export default function Counter({ value, min, max, onChange, label }) {
  const noun = label.toLowerCase()
  return (
    <div className="counter" role="group" aria-label={label}>
      <button type="button" className="counter__btn" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}
        aria-label={`Fewer ${noun}`}>
        −
      </button>
      <output className="counter__value mono" aria-live="polite" aria-label={`${value} ${noun}`}>
        {String(value).padStart(2, '0')}
      </output>
      <button type="button" className="counter__btn" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}
        aria-label={`More ${noun}`}>
        +
      </button>
    </div>
  )
}
