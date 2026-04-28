import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import LoadingSpinner from './LoadingSpinner'

const roleHome = {
  admin: '/admin',
  hod: '/hod',
  coordinator: '/coordinator',
  teacher: '/teacher',
}

const PublicRoute = () => {
  const { user, profile, loading } = useAuth()

  // Still initialising
  if (loading) return <LoadingSpinner fullScreen />

  // Logged in + profile loaded + active → go to portal
  if (user && profile && profile.is_active) {
    return <Navigate to={roleHome[profile.role] || '/admin'} replace />
  }

  // Logged in but profile not loaded yet → wait (brief spinner)
  // This prevents the login page from flashing after navigate()
  if (user && !profile) return <LoadingSpinner fullScreen />

  // Not logged in → show login/register
  return <Outlet />
}

export default PublicRoute
