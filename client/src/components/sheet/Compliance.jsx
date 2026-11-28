import { Check, RevTriangle } from '../icons'

export default function Compliance({ plan, redlines, activeCheck, onActiveCheck }) {
  const byId = Object.fromEntries(redlines.map((redline) => [redline.id, redline]))
  const total = plan.checks.length
  const failed = redlines.length

  return (
    <div className="compliance">
      <div className="compliance__head">
        <div className={`stamp stamp--large${failed ? ' stamp--red' : ''}`} aria-hidden="true">
          <span className="stamp__big mono">
            {total - failed}/{total}
          </span>
          <span className="stamp__small">{failed ? 'Revise' : 'Checked'}</span>
        </div>
        <p>
          {failed === 0
            ? 'This plan meets every rule the planner checks: the NBC 2016 room sizes and the house rules below.'
            : `${failed} check${failed > 1 ? 's' : ''} did not pass. ${failed > 1 ? 'They are' : 'It is'} clouded in red on the drawing - try another layout, or change the rooms or the plot.`}
        </p>
      </div>

      <ol className="checks">
        {plan.checks.map((check, i) => {
          const redline = byId[check.id]
          const hover = redline
            ? {
                tabIndex: 0,
                onMouseEnter: () => onActiveCheck(check.id),
                onMouseLeave: () => onActiveCheck(null),
                onFocus: () => onActiveCheck(check.id),
                onBlur: () => onActiveCheck(null),
              }
            : {}
          return (
            <li key={check.id} className={`check${redline ? ' check--fail' : ''}${activeCheck === check.id ? ' is-active' : ''}`} {...hover}>
              <span className="check__n mono">{String(i + 1).padStart(2, '0')}</span>
              <span className="check__mark">{redline ? <RevTriangle n={redline.n} /> : <Check size={18} />}</span>
              <div>
                <p className="check__label">{check.label}</p>
                <p className="check__detail">{check.detail}</p>
              </div>
              <span className="check__status mono">{redline ? 'Revise' : 'Complies'}</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
