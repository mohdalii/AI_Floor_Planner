export default function Stepper({ label, value, min, max, onChange, hint }) {
  const id = `stepper-${label.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-stone-700">
          {label}
        </label>
        {hint && <p className="text-xs text-stone-500">{hint}</p>}
      </div>
      <div className="flex items-center rounded-lg border border-stone-300 bg-white shadow-sm">
        <button
          type="button"
          className="h-9 w-9 rounded-l-lg text-lg text-stone-600 hover:bg-stone-100 disabled:opacity-40"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Fewer ${label.toLowerCase()}`}
        >
          −
        </button>
        <output id={id} className="w-9 text-center text-sm font-semibold tabular-nums" aria-live="polite">
          {value}
        </output>
        <button
          type="button"
          className="h-9 w-9 rounded-r-lg text-lg text-stone-600 hover:bg-stone-100 disabled:opacity-40"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`More ${label.toLowerCase()}`}
        >
          +
        </button>
      </div>
    </div>
  )
}
