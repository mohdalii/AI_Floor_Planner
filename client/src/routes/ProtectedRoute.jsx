import { Navigate, useLocation } from 'react-router-dom'
import { PageSpinner } from '../components/Feedback'
import useAuth from '../hooks/useAuth'

export default function ProtectedRoute({ children }) {
  const { user, ready } = useAuth()
  const location = useLocation()

  if (!ready) {
    return <PageSpinner />
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return children
}
