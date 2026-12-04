import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import LoadingScreen from './museum/LoadingScreen'

// L'expérience 3D s'ouvre directement (three.js reste dans un chunk séparé, chargé en différé).
const BreachExperience = lazy(() => import('./breach'))

export default function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <Suspense fallback={<LoadingScreen />}>
            <BreachExperience />
          </Suspense>
        }
      />
      {/* Ancien lien /breach conservé */}
      <Route path="/breach" element={<Navigate to={{ pathname: '/', search: window.location.search }} replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
