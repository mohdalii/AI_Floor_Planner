import { useState } from 'react'
import { formatINR, formatIndian, formatLakh } from '../../utils/format'

// The cost estimate laid out like an abstract of cost: rate × area, the
// share of each trade, and the main material quantities.
export default function Estimate({ cost }) {
  const [quality, setQuality] = useState(cost.quality)
  const tier = cost.tiers[quality]
  const largest = Math.max(...cost.breakdown.map((item) => item.percent))
  const share = cost.breakdown.reduce((sum, item) => sum + item.percent, 0)

  return (
    <div className="estimate">
      <div className="estimate__top">
        <div className="segmented estimate__spec" role="radiogroup" aria-label="Specification">
          {Object.entries(cost.tiers).map(([key, option]) => (
            <button key={key} type="button" role="radio" aria-checked={quality === key} onClick={() => setQuality(key)}>
              {option.label}
            </button>
          ))}
        </div>
        <p className="small muted">{tier.description}</p>
      </div>

      <div className="estimate__sum">
        <div className="estimate__total">
          <span className="label">Estimated construction cost</span>
          <strong className="mono">{formatLakh(tier.total)}</strong>
          <span className="mono small muted">
            likely {formatLakh(tier.low)} – {formatLakh(tier.high)}
          </span>
        </div>
        <div className="estimate__calc mono" aria-label={`${cost.built_up_sqft} square feet times ${tier.rate_per_sqft} rupees per square foot`}>
          <div>
            <span>{formatIndian(cost.built_up_sqft)}</span>
            <small>sq ft built-up</small>
          </div>
          <span className="estimate__op">×</span>
          <div>
            <span>{formatINR(tier.rate_per_sqft)}</span>
            <small>per sq ft</small>
          </div>
          <span className="estimate__op">=</span>
          <div>
            <span>{formatINR(tier.total)}</span>
            <small>{tier.label}</small>
          </div>
        </div>
      </div>

      <h4 className="estimate__title">Abstract of cost</h4>
      <div className="table-wrap">
        <table className="boq">
          <thead>
            <tr>
              <th scope="col">No.</th>
              <th scope="col">Item</th>
              <th scope="col" className="num">Share</th>
              <th scope="col" className="boq__bar-head">
                <span className="visually-hidden">Share bar</span>
              </th>
              <th scope="col" className="num">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {cost.breakdown.map((item, i) => (
              <tr key={item.item}>
                <td className="mono muted">{String(i + 1).padStart(2, '0')}</td>
                <th scope="row">{item.item}</th>
                <td className="mono num">{item.percent.toFixed(1)}%</td>
                <td className="boq__bar" aria-hidden="true">
                  <span style={{ width: `${(item.percent / largest) * 100}%` }} />
                </td>
                <td className="mono num">{formatIndian((tier.total * item.percent) / 100)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <th scope="row">Total</th>
              <td className="mono num">{Math.round(share)}%</td>
              <td />
              <td className="mono num">{formatIndian(tier.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <h4 className="estimate__title">Material take-off</h4>
      <dl className="takeoff">
        {cost.quantities.map((q) => (
          <div key={q.item}>
            <dt>{q.item}</dt>
            <dd className="mono">
              {formatIndian(q.quantity)} <span>{q.unit}</span>
            </dd>
          </div>
        ))}
      </dl>

      <p className="estimate__note small muted">{cost.note}</p>
    </div>
  )
}
