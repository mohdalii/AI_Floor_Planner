import { Link } from 'react-router-dom'
import PlanViewer from '../components/PlanViewer'
import samplePlan from '../assets/sample-plan.json'

const STEPS = [
  {
    title: 'Describe your home',
    text: 'Pick the number of bedrooms, bathrooms, balconies and store rooms, and optionally your plot size.',
  },
  {
    title: 'The model proposes a layout',
    text: 'A transformer trained on thousands of real apartment plans from the ResPlan dataset predicts where each room goes.',
  },
  {
    title: 'The planner makes it buildable',
    text: 'A rule-based solver and a space planner turn that into walls, doors and windows that meet NBC 2016 room sizes.',
  },
  {
    title: 'Take it further',
    text: 'Download a CAD drawing (DXF) or PNG, check the cost estimate and save plans to your account.',
  },
]

const FEATURES = [
  ['Indian standards', 'Minimum room sizes from NBC 2016, dimensions in feet and inches, costs in rupees.'],
  ['Fits your plot', 'Enter a 30×40 ft plot (or any size) and the house is planned to fit it.'],
  ['No wasted space', 'Rooms fill the building exactly; passages are added only where bedrooms need them.'],
  ['Explained', 'Every plan lists the checks it passes and shows each stage of how it was generated.'],
]

export default function HomePage() {
  return (
    <div>
      <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 lg:grid-cols-2 lg:py-20">
        <div>
          <p className="text-sm font-medium tracking-wide text-teal-700 uppercase">Floor plan generator</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">
            From a list of rooms to a buildable floor plan
          </h1>
          <p className="mt-5 max-w-xl text-lg text-stone-600">
            Tell the planner what your home needs. It lays out every room with walls, doors and windows, checks the
            plan against building rules, and estimates what it will cost to build.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/planner" className="btn-primary px-5 py-2.5 text-base">
              Start planning
            </Link>
            <a href="#how-it-works" className="btn-secondary px-5 py-2.5 text-base">
              How it works
            </a>
          </div>
        </div>
        <div className="card p-4">
          <PlanViewer plan={samplePlan} className="h-auto w-full" />
          <p className="mt-2 text-center text-xs text-stone-500">
            A generated 3 BHK - {samplePlan.building.width.toFixed(1)} m × {samplePlan.building.depth.toFixed(1)} m,{' '}
            {Math.round(samplePlan.metrics.built_up_area * 10.7639).toLocaleString('en-IN')} sq ft built-up
          </p>
        </div>
      </section>

      <section id="how-it-works" className="border-y border-stone-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14">
          <h2 className="text-2xl font-semibold text-stone-900">How it works</h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-700 text-sm font-semibold text-white">
                  {i + 1}
                </span>
                <h3 className="mt-3 font-semibold text-stone-900">{step.title}</h3>
                <p className="mt-1 text-sm text-stone-600">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(([title, text]) => (
            <div key={title} className="card p-5">
              <h3 className="font-semibold text-stone-900">{title}</h3>
              <p className="mt-1 text-sm text-stone-600">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
