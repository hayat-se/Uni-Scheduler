import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Search, UserCheck, UserX, Filter, Users } from 'lucide-react'
import toast from 'react-hot-toast'
import LoadingSpinner from '../../components/LoadingSpinner'

const roleBadge = {
  admin: 'badge-danger',
  hod: 'badge-info',
  coordinator: 'badge-warning',
  teacher: 'badge-success',
}

const UsersPage = () => {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  useEffect(() => { fetchUsers() }, [])

  const fetchUsers = async () => {
    try {
      // Step 1: fetch all users
      const { data: usersData, error } = await supabase
        .from('users')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error

      if (!usersData || usersData.length === 0) {
        setUsers([])
        return
      }

      // Step 2: collect unique department IDs
      const deptIds = [...new Set(usersData.map(u => u.department_id).filter(Boolean))]

      // Step 3: fetch all departments in one query
      let deptsMap = {}
      if (deptIds.length > 0) {
        const { data: deptsData } = await supabase
          .from('departments')
          .select('id, name, short_code')
          .in('id', deptIds)
        ;(deptsData || []).forEach(d => { deptsMap[d.id] = d })
      }

      // Step 4: attach department to each user
      const enriched = usersData.map(u => ({
        ...u,
        department: u.department_id ? deptsMap[u.department_id] ?? null : null,
      }))

      setUsers(enriched)
    } catch (error) {
      console.error(error)
      toast.error('Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  const handleActivate = async (userId) => {
    try {
      const { error } = await supabase.from('users').update({ is_active: true }).eq('id', userId)
      if (error) throw error
      toast.success('User activated!')
      fetchUsers()
    } catch {
      toast.error('Failed to activate user')
    }
  }

  const handleDeactivate = async (userId) => {
    if (!confirm('Deactivate this user?')) return
    try {
      const { error } = await supabase.from('users').update({ is_active: false }).eq('id', userId)
      if (error) throw error
      toast.success('User deactivated!')
      fetchUsers()
    } catch {
      toast.error('Failed to deactivate user')
    }
  }

  const filtered = users.filter((u) => {
    const matchSearch =
      u.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email?.toLowerCase().includes(searchTerm.toLowerCase())
    const matchRole = roleFilter === 'all' || u.role === roleFilter
    const matchStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && u.is_active) ||
      (statusFilter === 'pending' && !u.is_active)
    return matchSearch && matchRole && matchStatus
  })

  if (loading) {
    return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>
  }

  return (
    <div className="space-y-4 sm:space-y-6">

      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Users</h1>
        <p className="text-gray-500 text-sm mt-1">Manage user accounts and permissions</p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3 sm:p-4 space-y-3">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Search by name or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input-field pl-9 text-sm"
          />
        </div>
        {/* Role + Status filters side by side */}
        <div className="grid grid-cols-2 gap-3">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="input-field text-sm"
          >
            <option value="all">All Roles</option>
            <option value="admin">Admin</option>
            <option value="hod">HOD</option>
            <option value="coordinator">Coordinator</option>
            <option value="teacher">Teacher</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field text-sm"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
          </select>
        </div>
      </div>

      {/* Mobile card list */}
      <div className="sm:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
            <Users className="w-10 h-10 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-500 text-sm">No users found</p>
          </div>
        ) : (
          filtered.map((user) => (
            <div key={user.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center min-w-0">
                  <div className="w-10 h-10 bg-primary-100 rounded-full flex items-center justify-center flex-shrink-0">
                    <span className="text-primary-700 font-semibold text-sm">
                      {user.full_name?.charAt(0) || '?'}
                    </span>
                  </div>
                  <div className="ml-3 min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">
                      {user.title_prefix} {user.full_name}
                    </p>
                    <p className="text-xs text-gray-500 truncate">{user.email}</p>
                  </div>
                </div>
                <div className="ml-2 flex-shrink-0">
                  {user.is_active ? (
                    <button
                      onClick={() => handleDeactivate(user.id)}
                      className="flex items-center text-xs text-red-600 bg-red-50 px-2.5 py-1.5 rounded-lg font-medium"
                    >
                      <UserX className="w-3.5 h-3.5 mr-1" />
                      Deactivate
                    </button>
                  ) : (
                    <button
                      onClick={() => handleActivate(user.id)}
                      className="flex items-center text-xs text-green-600 bg-green-50 px-2.5 py-1.5 rounded-lg font-medium"
                    >
                      <UserCheck className="w-3.5 h-3.5 mr-1" />
                      Activate
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-3 flex items-center space-x-2 flex-wrap gap-y-1">
                <span className={`badge ${roleBadge[user.role] || 'badge-gray'} text-xs`}>
                  {user.role?.toUpperCase()}
                </span>
                <span className={`badge ${user.is_active ? 'badge-success' : 'badge-warning'} text-xs`}>
                  {user.is_active ? 'Active' : 'Pending'}
                </span>
                {user.department && (
                  <span className="badge badge-gray text-xs">
                    {user.department.short_code}
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['User', 'Role', 'Department', 'Status', 'Actions'].map((h) => (
                  <th key={h} className={`px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider ${h === 'Actions' ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="5" className="px-6 py-12 text-center text-gray-500">No users found</td>
                </tr>
              ) : (
                filtered.map((user) => (
                  <tr key={user.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="w-9 h-9 bg-primary-100 rounded-full flex items-center justify-center flex-shrink-0">
                          <span className="text-primary-700 font-semibold text-sm">
                            {user.full_name?.charAt(0) || '?'}
                          </span>
                        </div>
                        <div className="ml-3">
                          <p className="text-sm font-medium text-gray-900">
                            {user.title_prefix} {user.full_name}
                          </p>
                          <p className="text-xs text-gray-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`badge ${roleBadge[user.role] || 'badge-gray'}`}>
                        {user.role?.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                      {user.department
                        ? `${user.department.name} (${user.department.short_code})`
                        : <span className="text-gray-400">N/A</span>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`badge ${user.is_active ? 'badge-success' : 'badge-warning'}`}>
                        {user.is_active ? 'Active' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      {user.is_active ? (
                        <button
                          onClick={() => handleDeactivate(user.id)}
                          className="inline-flex items-center text-sm text-red-600 hover:text-red-800 font-medium"
                        >
                          <UserX className="w-4 h-4 mr-1" /> Deactivate
                        </button>
                      ) : (
                        <button
                          onClick={() => handleActivate(user.id)}
                          className="inline-flex items-center text-sm text-green-600 hover:text-green-800 font-medium"
                        >
                          <UserCheck className="w-4 h-4 mr-1" /> Activate
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-3 border-t border-gray-100 text-xs text-gray-500">
          Showing {filtered.length} of {users.length} users
        </div>
      </div>

    </div>
  )
}

export default UsersPage
