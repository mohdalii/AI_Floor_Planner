import Stepper from './Stepper'

const PRESETS = [
  [20, 30],
  [30, 40],
  [30, 50],
  [40, 60],
]

const QUALITIES = [
  ['basic', 'Basic'],
  ['standard', 'Standard'],
  ['premium', 'Premium'],
]

export default function RequirementsForm({ value, onChange, onSubmit, busy }) {
  const update = (changes) => onChange({ ...value, ...changes })
  const maxBathrooms = Math.min(value.bedrooms + 1, 5)

  const submit = (event) => {
    event.preventDefault()
    onSubmit()
  }

  return (
    <form onSubmit={submit} className="card space-y-5 p-5">
      <div>
        <h2 className="text-base font-semibold text-stone-900">Your home</h2>
        <p className="text-sm text-stone-500">Every plan includes a living / dining hall and a kitchen.</p>
      </div>

      <div className="divide-y divide-stone-100">
        <Stepper
          label="Bedrooms"
          value={value.bedrooms}
          min={1}
          max={5}
          onChange={(bedrooms) => update({ bedrooms, bathrooms: Math.min(value.bathrooms, bedrooms + 1) })}
        />
        <Stepper label="Bathrooms" value={value.bathrooms} min={1} max={maxBathrooms}
          hint="One is kept as a common bath" onChange={(bathrooms) => update({ bathrooms })} />
        <Stepper label="Balconies" value={value.balconies} min={0} max={3} onChange={(balconies) => update({ balconies })} />
        <Stepper label="Store rooms" value={value.storages} min={0} max={2} onChange={(storages) => update({ storages })} />
      </div>

      <fieldset className="space-y-3">
        <label className="flex items-center gap-2 text-sm font-medium text-stone-700">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-stone-300 accent-teal-700"
            checked={value.usePlot}
            onChange={(event) => update({ usePlot: event.target.checked })}
          />
          Fit the house to my plot
        </label>

        {value.usePlot && (
          <div className="space-y-3 rounded-lg bg-stone-50 p-3">
            <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <div>
                <label className="label" htmlFor="plot-width">Width (road side)</label>
                <input id="plot-width" type="number" min="1" step="0.5" required className="field"
                  value={value.plotWidth} onChange={(event) => update({ plotWidth: event.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="plot-depth">Depth</label>
                <input id="plot-depth" type="number" min="1" step="0.5" required className="field"
                  value={value.plotDepth} onChange={(event) => update({ plotDepth: event.target.value })} />
              </div>
              <select aria-label="Unit" className="field w-auto" value={value.plotUnit}
                onChange={(event) => update({ plotUnit: event.target.value })}>
                <option value="ft">ft</option>
                <option value="m">m</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map(([w, d]) => (
                <button
                  key={`${w}x${d}`}
                  type="button"
                  className="rounded-full border border-stone-300 bg-white px-2.5 py-0.5 text-xs text-stone-600 hover:border-teal-600 hover:text-teal-700"
                  onClick={() => update({ plotWidth: w, plotDepth: d, plotUnit: 'ft' })}
                >
                  {w}×{d} ft
                </button>
              ))}
            </div>
          </div>
        )}
      </fieldset>

      <div>
        <span className="label">Construction quality (for the cost estimate)</span>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-stone-100 p-1">
          {QUALITIES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => update({ quality: key })}
              className={`rounded-md py-1.5 text-sm ${value.quality === key ? 'bg-white font-medium text-teal-800 shadow-sm' : 'text-stone-600 hover:text-stone-900'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <button type="submit" className="btn-primary w-full py-2.5" disabled={busy}>
        {busy ? 'Generating…' : 'Generate floor plan'}
      </button>
    </form>
  )
}
