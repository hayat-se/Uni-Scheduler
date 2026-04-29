import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { LogIn, Mail, Lock, ArrowLeft, Shield, GraduationCap, BookOpen, Users } from 'lucide-react'
import toast from 'react-hot-toast'

const roleConfig = {
  admin: {
    title: 'Admin',
    subtitle: 'System Administration',
    icon: Shield,
    bg: 'bg-[#1e3a5f]',
    light: 'bg-[#1e3a5f]/10',
    text: 'text-[#1e3a5f]',
    ring: 'focus:ring-[#1e3a5f]/30',
    btn: 'bg-[#1e3a5f] hover:bg-[#16304f]',
  },
  hod: {
    title: 'Head of Department',
    subtitle: 'HOD Portal',
    icon: GraduationCap,
    bg: 'bg-[#2d6a4f]',
    light: 'bg-[#2d6a4f]/10',
    text: 'text-[#2d6a4f]',
    ring: 'focus:ring-[#2d6a4f]/30',
    btn: 'bg-[#2d6a4f] hover:bg-[#245a42]',
  },
  coordinator: {
    title: 'Coordinator',
    subtitle: 'Scheduling Portal',
    icon: Users,
    bg: 'bg-[#1a4971]',
    light: 'bg-[#1a4971]/10',
    text: 'text-[#1a4971]',
    ring: 'focus:ring-[#1a4971]/30',
    btn: 'bg-[#1a4971] hover:bg-[#143d60]',
  },
  teacher: {
    title: 'Teacher',
    subtitle: 'Faculty Portal',
    icon: BookOpen,
    bg: 'bg-[#0e7490]',
    light: 'bg-[#0e7490]/10',
    text: 'text-[#0e7490]',
    ring: 'focus:ring-[#0e7490]/30',
    btn: 'bg-[#0e7490] hover:bg-[#0b6278]',
  },
}

const roleHome = {
  admin: '/admin',
  hod: '/hod',
  coordinator: '/coordinator',
  teacher: '/teacher',
}

const LoginPage = () => {
  const [email, setEmail]           = useState('')
  const [password, setPassword]     = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [searchParams]              = useSearchParams()
  const navigate                    = useNavigate()

  // Get role from URL param, fallback to generic
  const roleKey  = searchParams.get('role') || 'admin'
  const config   = roleConfig[roleKey] || roleConfig.admin
  const RoleIcon = config.icon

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

      // 2. Fetch profile
      const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('role, is_active')
        .eq('id', authData.user.id)
        .maybeSingle()

      if (profileError || !profile) {
        toast.error('Profile not found. Contact the administrator.')
        await supabase.auth.signOut()
        return
      }

      if (!profile.is_active) {
        toast.error('Your account is not activated yet. Contact the administrator.')
        await supabase.auth.signOut()
        return
      }

      // 3. Warn if role mismatch (but still allow — admin can log in from any portal)
      if (roleKey !== 'admin' && profile.role !== roleKey) {
        toast.error(`This portal is for ${config.title}s. You are a ${profile.role}.`)
        await supabase.auth.signOut()
        return
      }

      // 4. Navigate
      toast.success('Signed in successfully!')
      navigate(roleHome[profile.role] || '/admin', { replace: true })

    } catch (err) {
      console.error(err)
      toast.error('Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">

      {/* Header */}
      <header className="bg-white border-b border-gray-200 py-4 px-6 flex items-center justify-between shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 bg-primary-600 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">US</span>
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900 leading-tight">UniScheduler</h1>
            <p className="text-xs text-gray-500 leading-tight">University Timetable Management System</p>
          </div>
        </div>
        <button
          onClick={() => navigate('/')}
          className="flex items-center text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 mr-1" />
          <span className="hidden sm:inline">Back to roles</span>
        </button>
      </header>

      {/* Main */}
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">

          {/* Role badge */}
          <div className="text-center">
            <div className={`inline-flex items-center justify-center w-16 h-16 ${config.bg} rounded-2xl shadow-lg mb-4`}>
              <RoleIcon className="w-8 h-8 text-white" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900">{config.title}</h2>
            <p className="text-gray-500 text-sm mt-1">{config.subtitle} · Sign In</p>
          </div>

          {/* Card */}
          <div className="bg-white rounded-2xl shadow-lg p-6 sm:p-8">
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
                    placeholder="your@email.com"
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
                className={`w-full ${config.btn} text-white font-medium py-2.5 px-4 rounded-lg flex items-center justify-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {submitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4 mr-2" />
                    Sign In as {config.title}
                  </>
                )}
              </button>
            </form>

            {/* Register link — only for teacher portal */}
            {roleKey === 'teacher' && (
              <div className="mt-5 text-center text-sm text-gray-500">
                New teacher?{' '}
                <Link to="/register" className={`font-medium ${config.text} hover:underline`}>
                  Register here
                </Link>
              </div>
            )}
          </div>

          {/* Back link */}
          <div className="text-center">
            <button
              onClick={() => navigate('/')}
              className="text-sm text-gray-400 hover:text-gray-600 transition-colors"
            >
              ← Choose a different role
            </button>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="py-4 text-center text-xs text-gray-400">
        © 2026 UniScheduler. All rights reserved.
      </footer>
    </div>
  )
}

export default LoginPage
