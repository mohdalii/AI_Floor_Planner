import { ArrowRight, RoomGlyph } from '../icons'
import {
  FIXED_ROOMS, OPTION_FIELDS, PLOT_PRESETS, QUALITIES, ROOM_FIELDS, SQFT_PER_M2, countSpaces, maxBathrooms, plotArea,
} from '../../utils/requirements'
import { formatIndian } from '../../utils/format'
import Counter from './Counter'
import PlotDiagram from './PlotDiagram'
import './brief.css'

const FT = 0.3048

function PresetShape({ w, d }) {
  const s = 18 / Math.max(w, d)
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
      <rect x={10 - (w * s) / 2} y={19 - d * s} width={w * s} height={d * s} />
    </svg>
  )
}

function plinthHint(form) {
  const plot = plotArea(form)
  const unit = form.plotUnit === 'ft' ? 'sq ft' : 'm²'
  const plinth = Number(form.plinth)
  if (!plinth || !plot) {
    return `Leave it empty to size the house from the rooms. The plot is ${formatIndian(plot || 0)} ${unit}.`
  }
  if (plinth >= plot) return `More than the plot's ${formatIndian(plot)} ${unit} - use a smaller plinth.`
  return `${Math.round((plinth / plot) * 100)}% of the plot built on; the rest stays open, so the house need not be a rectangle.`
}

// The client's brief: which rooms, which plot, which specification.
export default function BriefForm({ value, onChange, onSubmit, busy, ref }) {
  const update = (changes) => onChange({ ...value, ...changes })
  const bathLimit = maxBathrooms(value.bedrooms)
  const spaces = countSpaces(value)

  const setCount = (key, n) => {
    if (key === 'bedrooms') {
      update({ bedrooms: n, bathrooms: Math.min(value.bathrooms, maxBathrooms(n)) })
    } else {
      update({ [key]: n })
    }
  }

  // switching units converts the numbers rather than reinterpreting them
  const setUnit = (unit) => {
    if (unit === value.plotUnit) return
    const convert = (n) => {
      const number = Number(n)
      if (!Number.isFinite(number) || number <= 0) return n
      return unit === 'm' ? Math.round(number * FT * 10) / 10 : Math.round((number / FT) * 2) / 2
    }
    const plinth = Number(value.plinth)
    const area = plinth > 0 ? Math.round(unit === 'm' ? plinth / SQFT_PER_M2 : plinth * SQFT_PER_M2) : value.plinth
    update({ plotUnit: unit, plotWidth: convert(value.plotWidth), plotDepth: convert(value.plotDepth), plinth: area })
  }

  const submit = (event) => {
    event.preventDefault()
    onSubmit()
  }

  return (
    <form ref={ref} className="brief sheet" onSubmit={submit} aria-label="Brief">
      <header className="brief__head">
        <div>
          <span className="eyebrow">Sheet 00</span>
          <h2 className="heading">The brief</h2>
        </div>
        <p className="brief__count mono">
          <strong>{String(spaces).padStart(2, '0')}</strong> spaces
        </p>
      </header>

      <section className="brief__section" aria-labelledby="brief-rooms">
        <h3 id="brief-rooms" className="brief__title">
          <span aria-hidden="true">A</span>Rooms
        </h3>
        <ul className="room-list">
          {ROOM_FIELDS.map((field) => {
            const max = field.key === 'bathrooms' ? bathLimit : field.max
            const capped = field.key === 'bathrooms' && value.bathrooms >= bathLimit && bathLimit < field.max
            return (
              <li key={field.key} className="room-row">
                <RoomGlyph type={field.type} className="room-row__glyph" size={30} />
                <div>
                  <span className="room-row__label">{field.label}</span>
                  <span className="room-row__hint">{capped ? 'At most one more than bedrooms' : field.hint(value)}</span>
                </div>
                <Counter value={value[field.key]} min={field.min} max={max} label={field.label} onChange={(n) => setCount(field.key, n)} />
              </li>
            )
          })}
          {OPTION_FIELDS.map((field) => (
            <li key={field.key} className="room-row">
              <RoomGlyph type={field.type} className="room-row__glyph" size={30} />
              <div>
                <span className="room-row__label" id={`option-${field.key}`}>
                  {field.label}
                </span>
                <span className="room-row__hint">{field.hint(value)}</span>
              </div>
              <div className="segmented segmented--option" role="radiogroup" aria-labelledby={`option-${field.key}`}>
                {field.choices.map(([choice, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={Boolean(value[field.key]) === choice}
                    onClick={() => update({ [field.key]: choice })}>
                    {label}
                  </button>
                ))}
              </div>
            </li>
          ))}
          {FIXED_ROOMS.map((room) => (
            <li key={room.type} className="room-row room-row--fixed">
              <RoomGlyph type={room.type} className="room-row__glyph" size={30} />
              <div>
                <span className="room-row__label">{room.label}</span>
                <span className="room-row__hint">{room.hint}</span>
              </div>
              <span className="room-row__fixed mono">Always</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="brief__section" aria-labelledby="brief-plot">
        <h3 id="brief-plot" className="brief__title">
          <span aria-hidden="true">B</span>Plot
        </h3>
        <div className="segmented" role="radiogroup" aria-labelledby="brief-plot">
          <button type="button" role="radio" aria-checked={!value.usePlot} onClick={() => update({ usePlot: false })}>
            Size it for me
          </button>
          <button type="button" role="radio" aria-checked={value.usePlot} onClick={() => update({ usePlot: true })}>
            Fit my plot
          </button>
        </div>

        {value.usePlot ? (
          <div className="plot">
            <div className="plot__inputs">
              <label className="plot__field">
                <span className="label">Width · road</span>
                <input className="field" type="number" min="1" step="any" required inputMode="decimal" value={value.plotWidth}
                  onChange={(event) => update({ plotWidth: event.target.value })} />
              </label>
              <span className="plot__by" aria-hidden="true">
                ×
              </span>
              <label className="plot__field">
                <span className="label">Depth</span>
                <input className="field" type="number" min="1" step="any" required inputMode="decimal" value={value.plotDepth}
                  onChange={(event) => update({ plotDepth: event.target.value })} />
              </label>
              <div className="segmented segmented--unit" role="radiogroup" aria-label="Unit">
                {['ft', 'm'].map((unit) => (
                  <button key={unit} type="button" role="radio" aria-checked={value.plotUnit === unit} onClick={() => setUnit(unit)}>
                    {unit}
                  </button>
                ))}
              </div>
            </div>
            <div className="presets" aria-label="Common plot sizes">
              {PLOT_PRESETS.map(([w, d]) => {
                const active = value.plotUnit === 'ft' && Number(value.plotWidth) === w && Number(value.plotDepth) === d
                return (
                  <button key={`${w}x${d}`} type="button" className={`preset${active ? ' is-active' : ''}`} aria-pressed={active}
                    onClick={() => update({ plotWidth: w, plotDepth: d, plotUnit: 'ft' })}>
                    <PresetShape w={w} d={d} />
                    {w}×{d}
                  </button>
                )
              })}
            </div>
            <label className="plot__plinth">
              <span className="label">Plinth area · {value.plotUnit === 'ft' ? 'sq ft' : 'm²'}</span>
              <input className="field" type="number" min="1" step="any" inputMode="decimal"
                placeholder="Auto - from the rooms" value={value.plinth ?? ''}
                onChange={(event) => update({ plinth: event.target.value })} />
            </label>
            <p className="brief__hint">{plinthHint(value)}</p>
            <PlotDiagram width={Number(value.plotWidth)} depth={Number(value.plotDepth)} unit={value.plotUnit}
              plinth={Number(value.plinth) || null} />
          </div>
        ) : (
          <p className="brief__hint">The house is sized to fit the rooms. Choose “Fit my plot” to plan for a site, e.g. 30×40 ft.</p>
        )}
      </section>

      <section className="brief__section" aria-labelledby="brief-spec">
        <h3 id="brief-spec" className="brief__title">
          <span aria-hidden="true">C</span>Specification
        </h3>
        <div className="spec" role="radiogroup" aria-labelledby="brief-spec">
          {QUALITIES.map((quality) => (
            <button key={quality.key} type="button" role="radio" aria-checked={value.quality === quality.key} className="spec__option"
              onClick={() => update({ quality: quality.key })}>
              <span className="spec__box" aria-hidden="true" />
              <span className="spec__label">{quality.label}</span>
              <span className="spec__text">{quality.text}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="brief__submit">
        <button type="submit" className="btn btn--ink btn--lg btn--block" disabled={busy}>
          {busy ? 'Drafting…' : 'Draw the plan'}
          {!busy && <ArrowRight />}
          <kbd className="brief__kbd">Ctrl+Enter</kbd>
        </button>
      </div>
    </form>
  )
}
