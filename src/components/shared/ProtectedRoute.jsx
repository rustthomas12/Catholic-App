import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.jsx'
import LoadingSpinner from './LoadingSpinner'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'

// Routes that are never valid returnUrl targets (avoids redirect loops)
const AUTH_PATHS = new Set(['/login', '/signup', '/forgot-password', '/reset-password', '/check-email'])

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, loading, profile } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingSpinner fullPage />

  if (!isAuthenticated) {
    const returnPath = location.pathname + location.search
    const safeReturn = AUTH_PATHS.has(location.pathname) ? '/' : returnPath
    return (
      <Navigate
        to={`/login?returnUrl=${encodeURIComponent(safeReturn)}`}
        replace
      />
    )
  }

  // Block suspended users from all protected routes
  if (profile?.suspended_at) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center px-6">
        <div className="max-w-sm w-full text-center bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <div className="w-14 h-14 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <ExclamationTriangleIcon className="w-7 h-7 text-amber-600" />
          </div>
          <h2 className="font-bold text-navy text-lg mb-2">Account under review</h2>
          <p className="text-gray-500 text-sm leading-relaxed">
            Your account is temporarily suspended. Please contact{' '}
            <a href="mailto:info@getinfold.app" className="text-navy font-semibold hover:underline">
              info@getinfold.app
            </a>{' '}
            if you believe this is an error.
          </p>
        </div>
      </div>
    )
  }

  // A brand-new account that never went through onboarding (e.g. the email
  // was confirmed on another device, then they signed in here): start it
  // from Home. Older accounts are left alone.
  if (location.pathname === '/' && needsOnboarding(profile)) {
    return <Navigate to="/onboarding" replace />
  }

  return children
}

const NEW_ACCOUNT_MS = 3 * 24 * 60 * 60 * 1000

export function needsOnboarding(profile, now = Date.now()) {
  if (!profile || profile.onboarding_completed || profile.parish_id) return false
  const created = Date.parse(profile.created_at)
  return Number.isFinite(created) && now - created < NEW_ACCOUNT_MS
}
