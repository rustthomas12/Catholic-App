import { lazy, Suspense, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.jsx'
import { startTour, takeQueuedTour, useTourActive } from '../../lib/tour'

const Tour = lazy(() => import('./Tour'))

// Starts the tour on Home right after onboarding, and renders it whenever
// it's running (also when replayed from "How inFold works").
export default function TourHost() {
  const { user, profile } = useAuth()
  const { pathname } = useLocation()
  const active = useTourActive()

  useEffect(() => {
    if (!user || pathname !== '/' || profile?.onboarding_completed === false) return
    // Let Home settle first
    const timer = setTimeout(() => { if (takeQueuedTour(user.id)) startTour() }, 900)
    return () => clearTimeout(timer)
  }, [user, pathname, profile?.onboarding_completed])

  if (!active || !user) return null
  return <Suspense fallback={null}><Tour /></Suspense>
}
