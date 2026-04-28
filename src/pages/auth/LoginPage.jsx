import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { LogIn, Mail, Lock } from 'lucide-react'
import toast from 'react-hot-toast'

const roleHome = {
  admin: '/admin',
  hod: '/hod',
  coordinator: '/coordinator',
  teacher: '/teacher',
}

const LoginPage = () => {
  const [email, setEmail]         = useState('')
  const [password, setPassword]   = useState('')
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)

    try {
      // 1. Sign in
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({ email, password })

      if (authError) {
        toast.error(authError.message)
        return
      }

      const userId = authData.user.id
      console.log('Auth OK, userId:', userId)

      // 2. Fetch profile directly — no context dependency
      const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('role, is_active')
        .eq('id', userId)
        .maybeSingle()

      console.log('Profile result:', profile, profileError)

      if (profileError) {
        toast.error('Database error: ' + profileError.message)
        await supabase.auth.signOut()
        return
      }

      if (!profile) {
        toast.error('Profile not found. Please contact the administrator.')
        await supabase.auth.signOut()
        return
      }

      if (!profile.is_active) {
        toast.error('Your account is not activated yet. Contact the administrator.')
        await supabase.auth.signOut()
        return
      }

      // 3. Navigate
      const destination = roleHome[profile.role] || '/admin'
      console.log('Navigating to:', destination)
      toast.success('Signed in successfully!')
      navigate(destination, { replace: true })

    } catch (err) {
      console.error('Unexpected login error:', err)
      toast.error('Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-50 to-primary-100 py-8 px-4">
      <div className="w-full max-w-md space-y-6">

        {/* Header */}
        <div className="text-center">
          <div className="flex justify-center">
            <div className="w-14 h-14 bg-primary-600 rounded-2xl flex items-center justify-center shadow-lg">
              <LogIn className="w-7 h-7 text-white" />
            </div>
          </div>
          <h1 className="mt-5 text-2xl sm:text-3xl font-extrabold text-gray-900">
            UniScheduler
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            University Timetable Management System
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8">
          <form className="space-y-5" onSubmit={handleSubmit}>

            {/* Email */}
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field pl-10"
                  placeholder="admin@unischeduler.com"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pl-10"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full btn-primary flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                  Signing in...
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4 mr-2" />
                  Sign In
                </>
              )}
            </button>
          </form>

          <div className="mt-5 text-center text-sm text-gray-500">
            Don't have an account?{' '}
            <Link to="/register" className="font-medium text-primary-600 hover:text-primary-500">
              Register as Teacher
            </Link>
          </div>
        </div>

        <p className="text-center text-xs text-gray-400">
          © 2026 UniScheduler. All rights reserved.
        </p>
      </div>
    </div>
  )
}

export default LoginPage
