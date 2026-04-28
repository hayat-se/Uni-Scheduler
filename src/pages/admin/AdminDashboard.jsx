import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { Users, Building2, UserCheck, UserX, ChevronRight } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import { useAuth } from '../../contexts/AuthContext'

const AdminDashboard = () => {
  const { profile } = useAuth()
  const [stats, setStats] = useState({
    totalDepartments: 0,
    totalUsers: 0,
    activeUsers: 0,
    pendingUsers: 0,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchStats()
  }, [])

  const fetchStats = async () => {
    try {
      const [deptRes, totalRes, activeRes, pendingRes] = await Promise.all([
        supabase.from('departments').select('*', { count: 'exact', head: true }).eq('is_active', true),
        supabase.from('users').select('*', { count: 'exact', head: true }),
        supabase.from('users').select('*', { count: 'exact', head: true }).eq('is_active', true),
        supabase.from('users').select('*', { count: 'exact', head: true }).eq('is_active', false),
      ])

      setStats({
        totalDepartments: deptRes.count || 0,
        totalUsers: totalRes.count || 0,
        activeUsers: activeRes.count || 0,
        pendingUsers: pendingRes.count || 0,
      })
    } catch (error) {
      console.error('Error fetching stats:', error)
    } finally {
      setLoading(false)
    }
  }

  const statCards = [
    {
      name: 'Departments',
      value: stats.totalDepartments,
      icon: Building2,
      bgColor: 'bg-blue-50',
      iconColor: 'text-blue-600',
      valueColor: 'text-blue-700',
    },
    {
      name: 'Total Users',
      value: stats.totalUsers,
      icon: Users,
      bgColor: 'bg-purple-50',
      iconColor: 'text-purple-600',
      valueColor: 'text-purple-700',
    },
    {
      name: 'Active Users',
      value: stats.activeUsers,
      icon: UserCheck,
      bgColor: 'bg-green-50',
      iconColor: 'text-green-600',
      valueColor: 'text-green-700',
    },
    {
      name: 'Pending',
      value: stats.pendingUsers,
      icon: UserX,
      bgColor: 'bg-yellow-50',
      iconColor: 'text-yellow-600',
      valueColor: 'text-yellow-700',
    },
  ]

  const quickActions = [
    {
      title: 'Manage Departments',
      desc: 'Add or edit departments',
      icon: Building2,
      href: '/admin/departments',
    },
    {
      title: 'Manage Users',
      desc: 'Activate and assign roles',
      icon: Users,
      href: '/admin/users',
    },
    {
      title: 'Pending Approvals',
      desc: `${stats.pendingUsers} users waiting`,
      icon: UserX,
      href: '/admin/users',
    },
  ]

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  return (
    <div className="space-y-6">

      {/* Welcome header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">
          Welcome back 👋
        </h1>
        <p className="text-gray-500 mt-1 text-sm sm:text-base">
          {profile?.full_name} · Admin Portal
        </p>
      </div>

      {/* Stats grid — 2 cols on mobile, 4 on desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statCards.map((stat) => (
          <div key={stat.name} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs sm:text-sm font-medium text-gray-500 leading-tight">
                {stat.name}
              </p>
              <div className={`${stat.bgColor} p-2 rounded-lg`}>
                <stat.icon className={`w-4 h-4 sm:w-5 sm:h-5 ${stat.iconColor}`} />
              </div>
            </div>
            <p className={`text-2xl sm:text-3xl font-bold ${stat.valueColor}`}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Quick actions */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-gray-100">
          <h2 className="text-base sm:text-lg font-semibold text-gray-900">Quick Actions</h2>
        </div>
        <div className="divide-y divide-gray-100">
          {quickActions.map((action) => (
            <Link
              key={action.title}
              to={action.href}
              className="flex items-center px-4 sm:px-6 py-4 hover:bg-gray-50 transition-colors"
            >
              <div className="w-9 h-9 bg-primary-50 rounded-lg flex items-center justify-center flex-shrink-0">
                <action.icon className="w-5 h-5 text-primary-600" />
              </div>
              <div className="ml-3 flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900">{action.title}</p>
                <p className="text-xs text-gray-500 mt-0.5">{action.desc}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
            </Link>
          ))}
        </div>
      </div>

    </div>
  )
}

export default AdminDashboard
