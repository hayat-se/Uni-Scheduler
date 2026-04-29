import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Search, UserCheck, UserX, Users, Edit2, X } from 'lucide-react'
import toast from 'react-hot-toast'
import LoadingSpinner from '../../components/LoadingSpinner'

const roleBadge = {
  admin: 'badge-danger',
  hod: 'badge-info',
  coordinator: 'badge-warning',
  teacher: 'badge-success',
}

const approverLabel = {
  hod: 'Needs Admin approval',
  coordinator: 'Needs HOD approval',
  teacher: 'Needs Coordinator approval',
}

const UsersPage = () => {
  const [users, setUsers] = useState([])
  const [departments, setDepartments] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [editModal, setEditModal] = useState(null) // user being edited
  const [editForm, setEditForm] = useState({ role: '', department_id: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => { fetchUsers(); fetchDepartments() }, [])

  const fetchDepartments = async () => {
    const { data } = await supabase
      .from('departments')
      .select('id, name, short_code')
      .eq('is_active', true)
      .order('name')
    setDepartments(data || [])
  }

  const fetchUsers = async () => {
    try {
      const { data: usersData, error } = await supabase
        .from('users')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error

      if (!usersData || usersData.length === 0) {
        setUsers([])
        return
      }

      const deptIds = [...new Set(usersData.map(u => u.department_id).filter(Boolean))]
      let deptsMap = {}
      if (deptIds.length > 0) {
        const { data: deptsData } = await supabase
          .from('departments')
          .select('id, name, short_code')
          .in('id', deptIds)
        ;(deptsData || []).forEach(d => { deptsMap[d.id] = d })
      }

      setUsers(usersData.map(u => ({
        ...u,
        department: u.department_id ? deptsMap[u.department_id] ?? null : null,
      })))
    } catch {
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

  const openEditModal = (user) => {
    setEditModal(user)
    setEditForm({ role: user.role, department_id: user.department_id || '' })
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const updates = {
        role: editForm.role,
        department_id: editForm.department_id || null,
      }

      const { error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', editModal.id)
      if (error) throw error

      // If assigning HOD role, update department's hod_id
      if (editForm.role === 'hod' && editForm.department_id) {
        await supabase
          .from('departments')
          .update({ hod_id: editModal.id })
          .eq('id', editForm.department_id)
      }

      // If assigning coordinator role, update department's coordinator_id
      if (editForm.role === 'coordinator' && editForm.department_id) {
        await supabase
          .from('departments')
          .update({ coordinator_id: editModal.id })
          .eq('id', editForm.department_id)
      }

      toast.success('User updated successfully!')
      setEditModal(null)
      fetchUsers()
    } catch (err) {
      toast.error(err.message || 'Failed to update user')
    } finally {
      setSaving(false)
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
        <p className="text-gray-500 text-sm mt-1">Manage user accounts, roles, and permissions</p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3 sm:p-4 space-y-3">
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
        <div className="grid grid-cols-2 gap-3">
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="input-field text-sm">
            <option value="all">All Roles</option>
            <option value="admin">Admin</option>
            <option value="hod">HOD</option>
            <option value="coordinator">Coordinator</option>
            <option value="teacher">Teacher</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field text-sm">
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
          </select>
        </div>
      </div>

      {/* Mobile cards */}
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
                <button
                  onClick={() => openEditModal(user)}
                  className="p-1.5 text-primary-600 hover:bg-primary-50 rounded-lg ml-2 flex-shrink-0"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-3 flex items-center flex-wrap gap-2">
                <span className={`badge ${roleBadge[user.role] || 'badge-gray'} text-xs`}>
                  {user.role?.toUpperCase()}
                </span>
                <span className={`badge ${user.is_active ? 'badge-success' : 'badge-warning'} text-xs`}>
                  {user.is_active ? 'Active' : 'Pending'}
                </span>
                {user.department && (
                  <span className="badge badge-gray text-xs">{user.department.short_code}</span>
                )}
              </div>
              <div className="mt-3">
                {user.is_active ? (
                  <button
                    onClick={() => handleDeactivate(user.id)}
                    className="flex items-center text-xs text-red-600 bg-red-50 px-2.5 py-1.5 rounded-lg font-medium"
                  >
                    <UserX className="w-3.5 h-3.5 mr-1" /> Deactivate
                  </button>
                ) : (
                  <button
                    onClick={() => handleActivate(user.id)}
                    className="flex items-center text-xs text-green-600 bg-green-50 px-2.5 py-1.5 rounded-lg font-medium"
                  >
                    <UserCheck className="w-3.5 h-3.5 mr-1" /> Activate
                  </button>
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
                      <div>
                        <span className={`badge ${user.is_active ? 'badge-success' : 'badge-warning'}`}>
                          {user.is_active ? 'Active' : 'Pending'}
                        </span>
                        {!user.is_active && approverLabel[user.role] && (
                          <p className="text-xs text-gray-400 mt-1">{approverLabel[user.role]}</p>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end space-x-3">
                        <button
                          onClick={() => openEditModal(user)}
                          className="text-primary-600 hover:text-primary-800"
                          title="Edit role & department"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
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
                      </div>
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

      {/* Edit Role Modal */}
      {editModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <div>
                <h3 className="text-base font-semibold text-gray-900">Edit User</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {editModal.title_prefix} {editModal.full_name}
                </p>
              </div>
              <button onClick={() => setEditModal(null)} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="px-5 py-4 space-y-4">
              {/* Role */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Role</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  className="input-field"
                >
                  <option value="teacher">Teacher</option>
                  <option value="hod">HOD</option>
                  <option value="coordinator">Coordinator</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              {/* Department */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Department</label>
                <select
                  value={editForm.department_id}
                  onChange={(e) => setEditForm({ ...editForm, department_id: e.target.value })}
                  className="input-field"
                >
                  <option value="">No department</option>
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.short_code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Info box for HOD/Coordinator */}
              {(editForm.role === 'hod' || editForm.role === 'coordinator') && editForm.department_id && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-xs text-blue-700">
                  This user will be set as the <strong>{editForm.role === 'hod' ? 'HOD' : 'Coordinator'}</strong> of the selected department.
                </div>
              )}

              <div className="flex space-x-3 pt-2 pb-2">
                <button type="button" onClick={() => setEditModal(null)} className="flex-1 btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default UsersPage
