import { Route, Routes } from 'react-router-dom'
import Layout from './components/shell/Layout'
import AuthPage from './pages/AuthPage'
import HomePage from './pages/HomePage'
import MyPlansPage from './pages/MyPlansPage'
import NotFoundPage from './pages/NotFoundPage'
import PlanDetailPage from './pages/PlanDetailPage'
import PlannerPage from './pages/PlannerPage'
import ProtectedRoute from './routes/ProtectedRoute'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="planner" element={<PlannerPage />} />
        <Route path="login" element={<AuthPage mode="login" />} />
        <Route path="register" element={<AuthPage mode="register" />} />
        <Route
          path="plans"
          element={
            <ProtectedRoute>
              <MyPlansPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="plans/:id"
          element={
            <ProtectedRoute>
              <PlanDetailPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
