import { feetInches, formatArea, formatLakh, formatSheetDate, formatSqft, revLetter } from '../../utils/format'

function parkingNote(plan) {
  const parking = (plan.open_spaces || []).find((space) => space.type === 'parking')
  return parking ? `incl. parking, ${parking.cars} car${parking.cars > 1 ? 's' : ''}` : ''
}

function Cell({ label, children, className = '' }) {
  return (
    <div className={`tb-cell ${className}`}>
      <span className="tb-label">{label}</span>
      {children}
    </div>
  )
}

// The title block down the side of the plan sheet: what the drawing is, its
// key figures, the check stamp and the actions.
export default function TitleBlock({ plan, project, projectEditor, rev, client, date, actions, onStamp }) {
  const { width: W, depth: D } = plan.building
  const metrics = plan.metrics
  const cost = plan.cost
  const tier = cost?.tiers?.[cost.quality]
  const passed = plan.checks.filter((check) => check.passed).length
  const total = plan.checks.length
  const clean = passed === total

  return (
    <aside className="title-block" aria-label="Title block">
      <Cell label="Project" className="tb-cell--project">
        {projectEditor || <strong className="tb-project">{project}</strong>}
      </Cell>

      <div className="tb-row">
        <Cell label="Drawing">
          <span className="tb-value">Ground floor plan</span>
          {plan.edited && <span className="tb-sub">Edited by hand</span>}
        </Cell>
        <Cell label="Rev" className="tb-cell--rev">
          <span className="tb-rev mono">{rev === null || rev === undefined ? '—' : revLetter(rev)}</span>
        </Cell>
      </div>

      <div className="tb-row">
        <Cell label="Plot">
          {plan.plot ? (
            <>
              <span className="tb-value mono">
                {plan.plot.width.toFixed(2)} × {plan.plot.depth.toFixed(2)} m
              </span>
              <span className="tb-sub mono">
                {feetInches(plan.plot.width)} × {feetInches(plan.plot.depth)}
              </span>
            </>
          ) : (
            <>
              <span className="tb-value">Sized to fit</span>
              <span className="tb-sub mono">
                {W.toFixed(2)} × {D.toFixed(2)} m
              </span>
            </>
          )}
        </Cell>
        <Cell label="Plinth">
          <span className="tb-value mono">{formatArea(metrics.built_up_area)}</span>
          <span className="tb-sub mono">
            {formatSqft(metrics.built_up_area)}
            {metrics.plot_coverage ? ` · ${Math.round(metrics.plot_coverage * 100)}%` : ''}
          </span>
        </Cell>
      </div>

      <div className="tb-row">
        <Cell label="Carpet">
          <span className="tb-value mono">{formatArea(metrics.carpet_area)}</span>
          <span className="tb-sub mono">{Math.round(metrics.efficiency * 100)}% of plinth</span>
        </Cell>
        <Cell label="Open space">
          {metrics.open_area > 0 ? (
            <>
              <span className="tb-value mono">{formatArea(metrics.open_area)}</span>
              <span className="tb-sub mono">{parkingNote(plan) || formatSqft(metrics.open_area)}</span>
            </>
          ) : (
            <span className="tb-value">None</span>
          )}
        </Cell>
      </div>

      {tier && (
        <Cell label={`Estimate · ${tier.label}`}>
          <strong className="tb-cost mono">{formatLakh(tier.total)}</strong>
          <span className="tb-sub mono">
            {formatLakh(tier.low)} – {formatLakh(tier.high)}
          </span>
        </Cell>
      )}

      <div className="tb-row tb-row--stamp">
        <Cell label="Checked">
          <button type="button" className={`stamp${clean ? '' : ' stamp--red'}`} onClick={onStamp}
            aria-label={`${passed} of ${total} checks passed. Show the checks.`}>
            <span className="stamp__big mono">
              {passed}/{total}
            </span>
            <span className="stamp__small">{clean ? 'Checks passed' : `${total - passed} to revise`}</span>
          </button>
        </Cell>
        <Cell label="Date">
          <span className="tb-value mono">{date ? formatSheetDate(date) : '—'}</span>
        </Cell>
      </div>

      {actions && <div className="tb-actions">{actions}</div>}

      <Cell label="Drawn by" className="tb-cell--foot">
        <span className="tb-value">AI Floor Planner{client ? ` for ${client}` : ''}</span>
      </Cell>
    </aside>
  )
}
