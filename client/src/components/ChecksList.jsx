function Mark({ passed }) {
  return passed ? (
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700" aria-label="passed">
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
        <path d="M7.7 13.3 4.4 10l-1.2 1.2 4.5 4.5 9-9-1.2-1.2z" />
      </svg>
    </span>
  ) : (
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700" aria-label="failed">
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
        <path d="M9 4h2v8H9zm0 10h2v2H9z" />
      </svg>
    </span>
  )
}

export default function ChecksList({ checks }) {
  const failed = checks.filter((check) => !check.passed).length
  return (
    <div>
      <p className="mb-3 text-sm text-stone-600">
        {failed === 0
          ? 'This plan meets every rule the planner checks.'
          : `${failed} check${failed > 1 ? 's' : ''} did not pass - try another layout, or adjust the rooms or plot size.`}
      </p>
      <ul className="space-y-3">
        {checks.map((check) => (
          <li key={check.id} className="flex gap-3">
            <Mark passed={check.passed} />
            <div>
              <p className="text-sm font-medium text-stone-800">{check.label}</p>
              <p className="text-sm text-stone-500">{check.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
