import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import LoadingSpinner from './LoadingSpinner'

const roleHome = {
  admin: '/admin',
  hod: '/hod',
  coordinator: '/coordinator',
  teacher: '/teacher',
}

// Who activates a new account of each role
const approverFor = {
  hod: 'the system Admin',
  coordinator: 'your Head of Department',
  teacher: 'your department Coordinator',
}

const ProtectedRoute = ({ allowedRoles = [] }) => {
  const { user, profile, loading } = useAuth()
  const [timedOut, setTimedOut] = useState(false)

  // If loading takes more than 5 seconds, stop waiting
  useEffect(() => {
    if (!loading) {
      setTimedOut(false)
      return
    }
    const t = setTimeout(() => setTimedOut(true), 5000)
    return () => clearTimeout(t)
  }, [loading])

  // Still loading and not timed out
  if (loading && !timedOut) return <LoadingSpinner fullScreen />

  // No session
  if (!user) return <Navigate to="/login" replace />

  // Profile still null after timeout — force re-login
  if (!profile) return <Navigate to="/login" replace />

  // Account not activated
  if (!profile.is_active) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="max-w-sm w-full bg-white shadow-lg rounded-2xl p-8 text-center">
          <div className="w-14 h-14 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">Account Pending</h2>
          <p className="text-gray-500 text-sm mb-6">
            Your account is awaiting approval by {approverFor[profile.role] || 'an administrator'}.
          </p>
          <button
            onClick={async () => {
              const { supabase } = await import('../lib/supabase')
              await supabase.auth.signOut()
              window.location.href = '/login'
            }}
            className="btn-secondary w-full"
          >
            Back to Login
          </button>
        </div>
      </div>
    )
  }

  // Wrong role
  if (allowedRoles.length > 0 && !allowedRoles.includes(profile.role)) {
    return <Navigate to={roleHome[profile.role] || '/login'} replace />
  }

  return <Outlet />
}

export default ProtectedRoute
