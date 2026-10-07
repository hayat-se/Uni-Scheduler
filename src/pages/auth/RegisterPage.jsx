import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import {
  GraduationCap, BookOpen, Users,
  Mail, Lock, User, Building2, ArrowLeft, UserPlus, Info
} from 'lucide-react'
import toast from 'react-hot-toast'

// Role config — mirrors RoleSelectPage
const roleConfig = {
  hod: {
    title: 'Head of Department',
    subtitle: 'HOD Portal',
    icon: GraduationCap,
    bg: 'bg-[#2d6a4f]',
    btn: 'bg-[#2d6a4f] hover:bg-[#245a42]',
    text: 'text-[#2d6a4f]',
    approver: 'Admin',
    approvalDesc: 'Your account will be reviewed and activated by the system Admin.',
  },
  coordinator: {
    title: 'Coordinator',
    subtitle: 'Scheduling Portal',
    icon: Users,
    bg: 'bg-[#1a4971]',
    btn: 'bg-[#1a4971] hover:bg-[#143d60]',
    text: 'text-[#1a4971]',
    approver: 'HOD',
    approvalDesc: 'Your account will be reviewed and activated by the HOD of your department.',
  },
  teacher: {
    title: 'Teacher',
    subtitle: 'Faculty Portal',
    icon: BookOpen,
    bg: 'bg-[#0e7490]',
    btn: 'bg-[#0e7490] hover:bg-[#0b6278]',
    text: 'text-[#0e7490]',
    approver: 'Coordinator',
    approvalDesc: 'Your account will be reviewed and activated by the Coordinator of your department.',
  },
}

const TITLES = ['Mr.', 'Ms.', 'Mrs.', 'Dr.', 'Prof.', 'Engr.']

const RegisterPage = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const roleKey = searchParams.get('role') || 'teacher'
  // Redirect if invalid role or admin tries to register
  const config = roleConfig[roleKey]

  const [departments, setDepartments] = useState([])
  const [loading, setLoading] = useState(false)
  const [formData, setFormData] = useState({
    full_name: '',
    title_prefix: 'Mr.',
    department_id: '',
    email: '',
    password: '',
    confirmPassword: '',
  })

  useEffect(() => {
    if (!config) {
      navigate('/')
      return
    }
    fetchDepartments()
  }, [])

  const fetchDepartments = async () => {
    const { data } = await supabase
      .from('departments')
      .select('id, name, short_code')
      .eq('is_active', true)
      .order('name')
    setDepartments(data || [])
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    if (formData.password !== formData.confirmPassword) {
      toast.error('Passwords do not match')
      return
    }
    if (formData.password.length < 6) {
      toast.error('Password must be at least 6 characters')
      return
    }
    if (!formData.department_id) {
      toast.error('Please select a department')
      return
    }

    setLoading(true)
    try {
      // 1. Create auth user. The profile row is created by the database
      //    (handle_new_user trigger) from this metadata, always inactive.
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: formData.email,
        password: formData.password,
        options: {
          data: {
            full_name: formData.full_name,
            title_prefix: formData.title_prefix,
            role: roleKey,
            department_id: formData.department_id,
          },
        },
      })
      if (authError) {
        if (/database error/i.test(authError.message)) {
          throw new Error('Registration was rejected. Check the selected department and try again.')
        }
        throw authError
      }
      if (!authData.user) throw new Error('User creation failed')
      // With email confirmation on, Supabase reports an existing email this way
      if (authData.user.identities?.length === 0) {
        throw new Error('This email is already registered. Try signing in instead.')
      }

      // 2. Sign out immediately — they need approval first
      await supabase.auth.signOut()

      toast.success('Registration submitted! Waiting for approval.')
      navigate(`/register/pending?role=${roleKey}&approver=${config.approver}`)

    } catch (err) {
      console.error(err)
      toast.error(err.message || 'Registration failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (!config) return null

  const RoleIcon = config.icon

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
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-5">

          {/* Role badge */}
          <div className="text-center">
            <div className={`inline-flex items-center justify-center w-14 h-14 ${config.bg} rounded-2xl shadow-lg mb-3`}>
              <RoleIcon className="w-7 h-7 text-white" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900">{config.title}</h2>
            <p className="text-gray-500 text-sm mt-1">{config.subtitle} · Create Account</p>
          </div>

          {/* Approval info banner */}
          <div className="flex items-start space-x-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
            <Info className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-amber-800">Approval Required</p>
              <p className="text-xs text-amber-700 mt-0.5">{config.approvalDesc}</p>
            </div>
          </div>

          {/* Form card */}
          <div className="bg-white rounded-2xl shadow-lg p-6 sm:p-8">
            <form className="space-y-4" onSubmit={handleSubmit}>

              {/* Full Name */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Full Name</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    name="full_name"
                    type="text"
                    required
                    value={formData.full_name}
                    onChange={handleChange}
                    className="input-field pl-10"
                    placeholder="e.g. John Doe"
                  />
                </div>
              </div>

              {/* Title + Department — side by side */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Title</label>
                  <select
                    name="title_prefix"
                    value={formData.title_prefix}
                    onChange={handleChange}
                    className="input-field"
                  >
                    {TITLES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Department</label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <select
                      name="department_id"
                      required
                      value={formData.department_id}
                      onChange={handleChange}
                      className="input-field pl-9 text-sm"
                    >
                      <option value="">Select</option>
                      {departments.map(d => (
                        <option key={d.id} value={d.id}>{d.short_code}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Email */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={formData.email}
                    onChange={handleChange}
                    className="input-field pl-10"
                    placeholder="your@email.com"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={formData.password}
                    onChange={handleChange}
                    className="input-field pl-10"
                    placeholder="Min. 6 characters"
                  />
                </div>
              </div>

              {/* Confirm Password */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Confirm Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    className="input-field pl-10"
                    placeholder="••••••••"
                  />
                </div>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className={`w-full ${config.btn} text-white font-medium py-2.5 px-4 rounded-lg flex items-center justify-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-2`}
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                    Creating Account...
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 mr-2" />
                    Create Account
                  </>
                )}
              </button>
            </form>

            {/* Sign in link */}
            <div className="mt-5 text-center text-sm text-gray-500">
              Already have an account?{' '}
              <Link to={`/login?role=${roleKey}`} className={`font-medium ${config.text} hover:underline`}>
                Sign In
              </Link>
            </div>
          </div>

          {/* Back */}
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

export default RegisterPage
