import LoadingSpinner from '../components/LoadingSpinner'
import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  LayoutDashboard, CalendarDays, BookOpen,
  Users, DoorOpen, GraduationCap, UserCheck,
  LogOut, Menu, X, Layers, UsersRound, CalendarX2, CalendarClock, ClipboardCheck, Gauge,
} from 'lucide-react'
import { useState, useEffect, Suspense } from 'react'
import NotificationBell from '../components/NotificationBell'
import { supabase } from '../lib/supabase'

const CoordinatorLayout = () => {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)

  const [leaveCount, setLeaveCount] = useState(0)

  useEffect(() => {
    if (profile?.department_id) fetchPendingCount()
  }, [profile])

  const fetchPendingCount = async () => {
    const { count } = await supabase
      .from('users')
      .select('*', { count: 'exact', head: true })
      .eq('department_id', profile.department_id)
      .eq('role', 'teacher')
      .eq('is_active', false)
    setPendingCount(count || 0)
    // Leave requests waiting for review (the table exists once the Phase 5 migration is applied)
    const { count: leave } = await supabase
      .from('leave_requests')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending')
    setLeaveCount(leave || 0)
  }

  const handleSignOut = async () => {
    await signOut()
    navigate('/')
  }

  const navigation = [
    { name: 'Dashboard',      href: '/coordinator',                icon: LayoutDashboard, end: true },
    { name: 'Timetable',      href: '/coordinator/timetable',      icon: CalendarDays },
    { name: 'Approvals',      href: '/coordinator/approvals',      icon: UserCheck, badge: pendingCount },
    { name: 'Leave Requests', href: '/coordinator/leave',          icon: CalendarX2, badge: leaveCount },
    { name: 'Makeup Classes', href: '/coordinator/makeup',         icon: CalendarClock },
    { name: 'Attendance',     href: '/coordinator/attendance',     icon: ClipboardCheck },
    { name: 'Missed Hours',   href: '/coordinator/hours',          icon: Gauge },
    { name: 'Semesters',      href: '/coordinator/semesters',      icon: GraduationCap },
    { name: 'Sections',       href: '/coordinator/sections',       icon: Layers },
    { name: 'Groups',         href: '/coordinator/groups',         icon: UsersRound },
    { name: 'Courses',        href: '/coordinator/courses',        icon: BookOpen },
    { name: 'Rooms',          href: '/coordinator/rooms',          icon: DoorOpen },
    { name: 'Teachers',       href: '/coordinator/teachers',       icon: Users },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      {sidebarOpen && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <div className={`fixed inset-y-0 left-0 z-30 w-64 bg-white shadow-lg
        transform transition-transform duration-300 ease-in-out
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}>
        <div className="flex flex-col h-full">

          {/* Logo */}
          <div className="flex items-center justify-between h-16 px-4 border-b border-gray-200 flex-shrink-0">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-blue-700 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-sm">US</span>
              </div>
              <span className="ml-2 text-lg font-bold text-gray-900">UniScheduler</span>
            </div>
            <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-gray-500 rounded">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Role badge */}
          <div className="px-4 py-3 border-b border-gray-100">
            <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-1 rounded-full">
              Coordinator Portal
            </span>
            {profile?.department && (
              <p className="text-xs text-gray-500 mt-1 truncate">{profile.department.name}</p>
            )}
          </div>

          {/* Nav */}
          <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
            {navigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.href}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                    isActive ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'
                  }`
                }
              >
                <div className="flex items-center">
                  <item.icon className="w-5 h-5 mr-3 flex-shrink-0" />
                  {item.name}
                </div>
                {item.badge > 0 && (
                  <span className="bg-yellow-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          {/* User */}
          <div className="border-t border-gray-200 p-3 flex-shrink-0">
            <div className="flex items-center mb-3 min-w-0">
              <div className="w-9 h-9 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                <span className="text-blue-700 font-semibold text-sm">
                  {profile?.full_name?.charAt(0) || 'C'}
                </span>
              </div>
              <div className="ml-2 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {profile?.title_prefix} {profile?.full_name}
                </p>
                <p className="text-xs text-gray-500 truncate">{profile?.email}</p>
              </div>
            </div>
            <button
              onClick={handleSignOut}
              className="w-full flex items-center justify-center px-3 py-2 text-sm font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Sign Out
            </button>
          </div>
        </div>
      </div>

      {/* Main */}
      <div className="lg:pl-64 flex flex-col min-h-screen">
        <header className="sticky top-0 z-10 bg-white border-b border-gray-200 h-14 flex items-center justify-between px-4 flex-shrink-0">
          <button onClick={() => setSidebarOpen(true)}
            className="lg:hidden p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg">
            <Menu className="w-5 h-5" />
          </button>
          <div className="lg:hidden flex-1 ml-3">
            <span className="text-sm font-semibold text-gray-700">Coordinator Portal</span>
          </div>
          <div className="flex items-center space-x-2">
            <NotificationBell />
            {pendingCount > 0 && (
              <NavLink to="/coordinator/approvals"
                className="flex items-center text-xs font-medium text-yellow-700 bg-yellow-100 px-2.5 py-1.5 rounded-lg hover:bg-yellow-200 transition-colors">
                <UserCheck className="w-3.5 h-3.5 mr-1" />
                {pendingCount} pending
              </NavLink>
            )}
            <span className="badge bg-blue-100 text-blue-700 hidden sm:inline-flex">Coordinator</span>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6">
          <Suspense fallback={<div className="flex justify-center py-20"><LoadingSpinner size="lg" /></div>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

export default CoordinatorLayout
