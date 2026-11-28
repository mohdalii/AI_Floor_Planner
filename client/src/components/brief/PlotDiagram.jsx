import { formatIndian } from '../../utils/format'

const VIEW_W = 300
const VIEW_H = 176
const MAX_W = 196
const MAX_H = 104
const BASE = 128 // y of the plot's road edge

// The plot drawn to scale with its road side at the bottom.
export default function PlotDiagram({ width, depth, unit, plinth = null }) {
  const valid = width > 0 && depth > 0 && Number.isFinite(width) && Number.isFinite(depth)
  const s = valid ? Math.min(MAX_W / width, MAX_H / depth) : 1
  const w = valid ? width * s : 120
  const h = valid ? depth * s : 80
  const x = (VIEW_W - w) / 2 - 8
  const y = BASE - h
  const m2 = valid ? width * depth * (unit === 'ft' ? 0.09290304 : 1) : 0
  const ft2 = valid ? (unit === 'ft' ? width * depth : m2 * 10.7639) : 0
  const number = (n) => (Number.isInteger(n) ? n : n.toFixed(1))

  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="plot-diagram" role="img"
      aria-label={valid ? `Plot ${width} by ${depth} ${unit}, road side at the bottom` : 'Enter the plot size'}>
      <defs>
        <pattern id="plot-road" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0V6" className="plot-diagram__hatch" />
        </pattern>
      </defs>
      <rect className="plot-diagram__road" x={8} y={BASE + 8} width={VIEW_W - 16} height={14} fill="url(#plot-road)" />
      <text className="plot-diagram__small" x={14} y={BASE + 36}>ROAD</text>

      <rect className={`plot-diagram__plot${valid ? '' : ' is-empty'}`} x={x} y={y} width={w} height={h} />
      {valid ? (
        <>
          {/* the area goes inside the plot when it fits, else to its left */}
          <text className="plot-diagram__area" x={w >= 104 ? x + w / 2 : x - 12} y={y + h / 2 - 3}
            textAnchor={w >= 104 ? 'middle' : 'end'}>
            {formatIndian(ft2)} sq ft
          </text>
          <text className="plot-diagram__small" x={w >= 104 ? x + w / 2 : x - 12} y={y + h / 2 + 12}
            textAnchor={w >= 104 ? 'middle' : 'end'}>
            {m2.toFixed(1)} m²
          </text>
          {plinth > 0 && plinth < width * depth && (
            <text className="plot-diagram__small" x={w >= 104 ? x + w / 2 : x - 12} y={y + h / 2 + 25}
              textAnchor={w >= 104 ? 'middle' : 'end'}>
              {Math.round((plinth / (width * depth)) * 100)}% built
            </text>
          )}

          <g className="plot-diagram__dim">
            <line x1={x} x2={x + w} y1={y - 10} y2={y - 10} />
            <line x1={x} x2={x} y1={y - 15} y2={y - 3} />
            <line x1={x + w} x2={x + w} y1={y - 15} y2={y - 3} />
            <line className="tick" x1={x - 3} y1={y - 7} x2={x + 3} y2={y - 13} />
            <line className="tick" x1={x + w - 3} y1={y - 7} x2={x + w + 3} y2={y - 13} />
            <text x={x + w / 2} y={y - 14} textAnchor="middle">
              {number(width)} {unit}
            </text>
          </g>
          <g className="plot-diagram__dim">
            <line x1={x + w + 10} x2={x + w + 10} y1={y} y2={y + h} />
            <line x1={x + w + 3} x2={x + w + 15} y1={y} y2={y} />
            <line x1={x + w + 3} x2={x + w + 15} y1={y + h} y2={y + h} />
            <line className="tick" x1={x + w + 7} y1={y + 3} x2={x + w + 13} y2={y - 3} />
            <line className="tick" x1={x + w + 7} y1={y + h + 3} x2={x + w + 13} y2={y + h - 3} />
            <text x={x + w + 20} y={y + h / 2 + 4}>
              {number(depth)} {unit}
            </text>
          </g>
        </>
      ) : (
        <text className="plot-diagram__small" x={x + w / 2} y={y + h / 2 + 4} textAnchor="middle">
          Enter the plot size
        </text>
      )}
    </svg>
  )
}
