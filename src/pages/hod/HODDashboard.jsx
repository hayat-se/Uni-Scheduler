import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import {
  CalendarDays, BookOpen, Users, AlertTriangle,
  CheckCircle, Clock, ChevronRight, RefreshCw
} from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'

const HODDashboard = () => {
  const { profile } = useAuth()
  const [stats, setStats] = useState({
    totalTeachers: 0,
    totalCourses: 0,
    pendingChanges: 0,
    criticalTeachers: 0,
  })
  const [pendingChanges, setPendingChanges] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (profile?.department_id) fetchDashboardData()
  }, [profile])

  const fetchDashboardData = async () => {
    try {
      const deptId = profile.department_id

      const [teachersRes, coursesRes, changesRes, pendingCountRes] = await Promise.all([
        supabase.from('users').select('*', { count: 'exact', head: true })
          .eq('department_id', deptId).eq('role', 'teacher').eq('is_active', true),
        supabase.from('courses').select('*', { count: 'exact', head: true })
          .eq('department_id', deptId).eq('is_active', true),
        supabase.from('timetable_changes').select(`
          id, change_type, status, created_at, section:sections(name),
          changed_by_user:users!timetable_changes_changed_by_fkey(full_name, title_prefix),
          timetable_slot:timetable_slots(
            day, start_slot, end_slot,
            course_assignment:course_assignments(
              course:courses(name, short_code)
            )
          )
        `).eq('status', 'pending').order('created_at').limit(5),
        supabase.from('timetable_changes').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      ])

      setStats({
        totalTeachers: teachersRes.count || 0,
        totalCourses: coursesRes.count || 0,
        pendingChanges: pendingCountRes.count ?? changesRes.data?.length ?? 0,
        criticalTeachers: 0,
      })
      setPendingChanges(changesRes.data || [])
    } catch (err) {
      console.error('Dashboard error:', err)
    } finally {
      setLoading(false)
    }
  }

  const statCards = [
    { name: 'Teachers', value: stats.totalTeachers, icon: Users, bg: 'bg-blue-50', color: 'text-blue-600' },
    { name: 'Courses', value: stats.totalCourses, icon: BookOpen, bg: 'bg-purple-50', color: 'text-purple-600' },
    { name: 'Pending Changes', value: stats.pendingChanges, icon: Clock, bg: 'bg-yellow-50', color: 'text-yellow-600' },
    { name: 'Critical Alerts', value: stats.criticalTeachers, icon: AlertTriangle, bg: 'bg-red-50', color: 'text-red-600' },
  ]

  const quickLinks = [
    { title: 'View Timetable', desc: 'See full department schedule', icon: CalendarDays, href: '/hod/timetable' },
    { title: 'Assign Courses', desc: 'Assign courses to teachers', icon: BookOpen, href: '/hod/courses' },
    { title: 'Teacher Profiles', desc: 'View availability & hours', icon: Users, href: '/hod/teachers' },
    { title: 'Department Settings', desc: 'Coordinator autonomy toggle', icon: RefreshCw, href: '/hod/settings' },
  ]

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Welcome back 👋</h1>
        <p className="text-gray-500 mt-1 text-sm">
          {profile?.title_prefix} {profile?.full_name} · HOD Portal
          {profile?.department && ` · ${profile.department.name}`}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statCards.map((s) => (
          <div key={s.name} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs sm:text-sm font-medium text-gray-500">{s.name}</p>
              <div className={`${s.bg} p-2 rounded-lg`}>
                <s.icon className={`w-4 h-4 sm:w-5 sm:h-5 ${s.color}`} />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-gray-900">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pending Changes */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">Pending Timetable Changes</h2>
            <Link to="/hod/timetable?tab=changes" className="text-xs text-indigo-600 font-medium hover:underline">
              View all
            </Link>
          </div>
          <div className="divide-y divide-gray-50">
            {pendingChanges.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <CheckCircle className="w-8 h-8 text-green-400 mx-auto mb-2" />
                <p className="text-sm text-gray-500">No pending changes</p>
              </div>
            ) : (
              pendingChanges.map((change) => (
                <div key={change.id} className="px-4 sm:px-6 py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      {change.timetable_slot?.course_assignment?.course?.name || (change.change_type === 'bulk_delete' ? 'Clear the whole timetable' : 'New class')}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {change.section?.name ? `${change.section.name} · ` : ''}By {change.changed_by_user?.full_name} ·{' '}
                      <span className={`font-medium ${
                        change.change_type === 'create' ? 'text-green-600' :
                        change.change_type === 'delete' ? 'text-red-600' : 'text-yellow-600'
                      }`}>
                        {{ create: 'add', update: 'change', delete: 'remove', bulk_delete: 'clear all' }[change.change_type] || change.change_type}
                      </span>
                    </p>
                  </div>
                  <Link
                    to="/hod/timetable?tab=changes"
                    className="text-xs text-indigo-600 font-medium hover:underline ml-2"
                  >
                    Review
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Quick Links */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">Quick Actions</h2>
          </div>
          <div className="divide-y divide-gray-50">
            {quickLinks.map((link) => (
              <Link
                key={link.title}
                to={link.href}
                className="flex items-center px-4 sm:px-6 py-3.5 hover:bg-gray-50 transition-colors"
              >
                <div className="w-9 h-9 bg-indigo-50 rounded-lg flex items-center justify-center flex-shrink-0">
                  <link.icon className="w-5 h-5 text-indigo-600" />
                </div>
                <div className="ml-3 flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">{link.title}</p>
                  <p className="text-xs text-gray-500">{link.desc}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default HODDashboard
