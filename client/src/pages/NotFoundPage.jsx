import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="text-sm font-medium text-teal-700">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-stone-900">This page does not exist</h1>
      <Link to="/" className="btn-primary mt-6">
        Go to the home page
      </Link>
    </div>
  )
}
