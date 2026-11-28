import samplePlan from '../../assets/sample-plan.json'
import PlanDrawing from '../drawing/PlanDrawing'
import Zones from './Zones'
import './sheet.css'

// The plan sheet before anything is drawn: a faint construction-line ghost.
export default function EmptySheet({ overlay = null }) {
  return (
    <article className="sheet plan-sheet plan-sheet--empty" aria-label="Plan sheet, not drawn yet">
      <Zones />
      <div className="plan-sheet__grid plan-sheet__grid--empty">
        <div className="plan-sheet__drawing">
          <div className="ghost" aria-hidden="true">
            <PlanDrawing plan={samplePlan} mode="thumb" />
          </div>
          <div className="empty-copy">
            <span className="eyebrow">Sheet A-101 · not drawn yet</span>
            <h2 className="heading">No drawing on the board</h2>
            <p>
              Fill in the brief and press <strong>Draw the plan</strong>. Each plan takes a second or two. “Another layout” then draws
              a new revision of the same rooms.
            </p>
          </div>
          {overlay}
        </div>
      </div>
    </article>
  )
}
