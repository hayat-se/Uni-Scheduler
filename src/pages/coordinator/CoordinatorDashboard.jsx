import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import {
  CalendarDays, BookOpen, Users, DoorOpen,
  GraduationCap, UserCheck, ChevronRight, Clock,
  CheckCircle, Layers,
} from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'

const CoordinatorDashboard = () => {
  const { profile } = useAuth()
  const [stats, setStats] = useState({
    teachers: 0, courses: 0, rooms: 0,
    sections: 0, pendingTeachers: 0, activeSemester: null,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (profile?.department_id) fetchStats()
  }, [profile])

  const fetchStats = async () => {
    try {
      const deptId = profile.department_id
      const [teachersRes, coursesRes, roomsRes, sectionsRes, pendingRes, semesterRes] =
        await Promise.all([
          supabase.from('users').select('*', { count: 'exact', head: true })
            .eq('department_id', deptId).eq('role', 'teacher').eq('is_active', true),
          supabase.from('courses').select('*', { count: 'exact', head: true })
            .eq('department_id', deptId).eq('is_active', true),
          supabase.from('rooms').select('*', { count: 'exact', head: true })
            .eq('department_id', deptId).eq('is_active', true),
          supabase.from('sections').select('*', { count: 'exact', head: true })
            .eq('department_id', deptId),
          supabase.from('users').select('*', { count: 'exact', head: true })
            .eq('department_id', deptId).eq('role', 'teacher').eq('is_active', false),
          supabase.from('semesters').select('id, name')
            .eq('department_id', deptId).eq('is_active', true).maybeSingle(),
        ])

      setStats({
        teachers: teachersRes.count || 0,
        courses: coursesRes.count || 0,
        rooms: roomsRes.count || 0,
        sections: sectionsRes.count || 0,
        pendingTeachers: pendingRes.count || 0,
        activeSemester: semesterRes.data,
      })
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const statCards = [
    { name: 'Active Teachers', value: stats.teachers,  icon: Users,         bg: 'bg-blue-50',   color: 'text-blue-600' },
    { name: 'Courses',         value: stats.courses,   icon: BookOpen,      bg: 'bg-purple-50', color: 'text-purple-600' },
    { name: 'Rooms',           value: stats.rooms,     icon: DoorOpen,      bg: 'bg-green-50',  color: 'text-green-600' },
    { name: 'Sections',        value: stats.sections,  icon: Layers,        bg: 'bg-orange-50', color: 'text-orange-600' },
  ]

  const quickLinks = [
    { title: 'Manage Timetable',    desc: 'Create & edit the weekly schedule', icon: CalendarDays, href: '/coordinator/timetable' },
    { title: 'Manage Semesters',    desc: 'Create and activate semesters',     icon: GraduationCap, href: '/coordinator/semesters' },
    { title: 'Manage Sections',     desc: 'Add sections for each semester',    icon: Layers,       href: '/coordinator/sections' },
    { title: 'Manage Courses',      desc: 'Add courses with credit hours',     icon: BookOpen,     href: '/coordinator/courses' },
    { title: 'Manage Rooms',        desc: 'Add classrooms and labs',           icon: DoorOpen,     href: '/coordinator/rooms' },
    { title: 'Teacher Approvals',   desc: `${stats.pendingTeachers} pending`,  icon: UserCheck,    href: '/coordinator/approvals' },
  ]

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Welcome back 👋</h1>
        <p className="text-gray-500 mt-1 text-sm">
          {profile?.title_prefix} {profile?.full_name} · Coordinator Portal
          {profile?.department && ` · ${profile.department.name}`}
        </p>
      </div>

      {/* Active Semester Banner */}
      {stats.activeSemester ? (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle className="w-5 h-5 text-blue-600 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-blue-800">Active Semester</p>
              <p className="text-xs text-blue-600">{stats.activeSemester.name}</p>
            </div>
          </div>
          <Link to="/coordinator/timetable" className="text-xs text-blue-700 font-medium hover:underline">
            View Timetable →
          </Link>
        </div>
      ) : (
        <div className="bg-yellow-50 border border-yellow-200 rounded-xl px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Clock className="w-5 h-5 text-yellow-600 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-yellow-800">No Active Semester</p>
              <p className="text-xs text-yellow-600">Create and activate a semester to start scheduling</p>
            </div>
          </div>
          <Link to="/coordinator/semesters" className="text-xs text-yellow-700 font-medium hover:underline">
            Create Semester →
          </Link>
        </div>
      )}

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

      {/* Quick Links */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">Quick Actions</h2>
        </div>
        <div className="divide-y divide-gray-50">
          {quickLinks.map((link) => (
            <Link key={link.title} to={link.href}
              className="flex items-center px-4 sm:px-6 py-3.5 hover:bg-gray-50 transition-colors">
              <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center flex-shrink-0">
                <link.icon className="w-5 h-5 text-blue-600" />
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
  )
}

export default CoordinatorDashboard
