import { useState } from 'react'
import { formatINR, formatLakh } from '../utils/format'

export default function CostPanel({ cost }) {
  const [quality, setQuality] = useState(cost.quality)
  const tier = cost.tiers[quality]
  const largest = Math.max(...cost.breakdown.map((item) => item.percent))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Construction quality">
        {Object.entries(cost.tiers).map(([key, option]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={quality === key}
            onClick={() => setQuality(key)}
            className={`rounded-full border px-3 py-1 text-sm ${
              quality === key ? 'border-teal-700 bg-teal-700 text-white' : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg bg-teal-50 p-4 sm:col-span-2">
          <p className="text-sm text-teal-900">Estimated construction cost</p>
          <p className="mt-1 text-3xl font-semibold text-teal-900">{formatLakh(tier.total)}</p>
          <p className="mt-1 text-sm text-teal-800">
            Likely range {formatLakh(tier.low)} – {formatLakh(tier.high)}
          </p>
        </div>
        <div className="rounded-lg bg-stone-100 p-4 text-sm text-stone-700">
          <p>
            <span className="font-semibold">{cost.built_up_sqft.toLocaleString('en-IN')}</span> sq ft built-up
          </p>
          <p className="mt-1">
            × <span className="font-semibold">{formatINR(tier.rate_per_sqft)}</span> per sq ft
          </p>
          <p className="mt-2 text-xs text-stone-500">{tier.description}</p>
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-sm font-semibold text-stone-800">Where the money goes</h4>
        <ul className="space-y-1.5">
          {cost.breakdown.map((item) => (
            <li key={item.item} className="grid grid-cols-[9rem_1fr_6.5rem] items-center gap-3 text-sm">
              <span className="text-stone-600">{item.item}</span>
              <span className="h-2 rounded-full bg-stone-100">
                <span className="block h-2 rounded-full bg-teal-600" style={{ width: `${(item.percent / largest) * 100}%` }} />
              </span>
              <span className="text-right text-stone-700 tabular-nums">{formatINR((tier.total * item.percent) / 100)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap gap-3">
        {cost.quantities.map((q) => (
          <div key={q.item} className="rounded-lg border border-stone-200 px-3 py-2 text-sm">
            <span className="text-stone-500">{q.item}: </span>
            <span className="font-medium text-stone-800">
              {q.quantity.toLocaleString('en-IN')} {q.unit}
            </span>
          </div>
        ))}
      </div>

      <p className="text-xs text-stone-500">{cost.note}</p>
    </div>
  )
}
