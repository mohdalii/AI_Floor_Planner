import './drawing.css'

const STAGE_NAMES = ['model prediction', 'after the solver', 'final plan']

// One frame of the model -> solver -> planner sequence. Rooms are unit squares
// moved with CSS transforms, so changing `stage` animates every room from one
// stage's box to the next. Overlapping boxes look darker because their
// translucent fills stack.
export default function StageDiagram({ stages, plan, stage, onion = false, labels = true, className = '' }) {
  const { entities, frame } = stages
  const D = plan.building.depth
  const Y = (y) => D - y
  const pad = 0.45
  const viewBox = `${frame.x0 - pad} ${Y(frame.y1) - pad} ${frame.x1 - frame.x0 + 2 * pad} ${frame.y1 - frame.y0 + 2 * pad}`
  const place = ([cx, cy, w, h]) => `translate(${cx - w / 2}px, ${Y(cy + h / 2)}px) scale(${w}, ${h})`

  return (
    <svg viewBox={viewBox} className={`stage ${className}`} role="img" aria-label={`Room boxes, ${STAGE_NAMES[stage]}`}>
      {onion && stage > 0 && (
        <g className="stage__ghost" aria-hidden="true">
          {entities.map((entity) =>
            entity.boxes[stage - 1] ? (
              <rect key={entity.key} x={0} y={0} width={1} height={1} vectorEffect="non-scaling-stroke"
                style={{ transform: place(entity.boxes[stage - 1]) }} />
            ) : null,
          )}
        </g>
      )}

      <g className="stage__walls" style={{ opacity: stage === 2 ? 1 : 0 }} aria-hidden="true">
        {(plan.walls || []).map((wall, i) => {
          const [x, y, w, h] = wall.rect
          return <rect key={i} className={wall.kind === 'railing' ? 'railing' : undefined} x={x} y={Y(y + h)} width={w} height={h} />
        })}
      </g>

      {entities.map((entity) => {
        const box = entity.boxes[stage] || entity.boxes.find(Boolean)
        const [cx, cy] = box
        return (
          <g key={entity.key} className={`stage__room stage__room--${entity.type}`} style={{ opacity: entity.boxes[stage] ? 1 : 0 }}>
            <rect x={0} y={0} width={1} height={1} vectorEffect="non-scaling-stroke" style={{ transform: place(box) }} />
            {labels && (
              <text fontSize={entity.fontSize} style={{ transform: `translate(${cx}px, ${Y(cy)}px)` }}>
                {entity.short}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
