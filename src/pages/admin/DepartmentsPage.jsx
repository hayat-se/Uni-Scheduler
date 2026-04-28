import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Plus, Edit2, Trash2, Building2, Search, X } from 'lucide-react'
import toast from 'react-hot-toast'
import LoadingSpinner from '../../components/LoadingSpinner'

const DepartmentsPage = () => {
  const [departments, setDepartments] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editingDept, setEditingDept] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState({ name: '', short_code: '' })

  useEffect(() => { fetchDepartments() }, [])

  const fetchDepartments = async () => {
    try {
      const { data: depts, error } = await supabase
        .from('departments')
        .select('*')
        .order('name')
      if (error) throw error

      if (!depts || depts.length === 0) {
        setDepartments([])
        return
      }

      // Collect all unique user IDs (hod + coordinator)
      const userIds = [...new Set([
        ...depts.map(d => d.hod_id).filter(Boolean),
        ...depts.map(d => d.coordinator_id).filter(Boolean),
      ])]

      // Fetch all relevant users in one query
      let usersMap = {}
      if (userIds.length > 0) {
        const { data: usersData } = await supabase
          .from('users')
          .select('id, full_name, title_prefix')
          .in('id', userIds)
        ;(usersData || []).forEach(u => { usersMap[u.id] = u })
      }

      // Attach hod and coordinator to each department
      const enriched = depts.map(dept => ({
        ...dept,
        hod: dept.hod_id ? usersMap[dept.hod_id] ?? null : null,
        coordinator: dept.coordinator_id ? usersMap[dept.coordinator_id] ?? null : null,
      }))

      setDepartments(enriched)
    } catch (error) {
      console.error(error)
      toast.error('Failed to load departments')
    } finally {
      setLoading(false)
    }
  }

  const openModal = (dept = null) => {
    setEditingDept(dept)
    setFormData(dept ? { name: dept.name, short_code: dept.short_code } : { name: '', short_code: '' })
    setShowModal(true)
  }

  const closeModal = () => {
    setShowModal(false)
    setEditingDept(null)
    setFormData({ name: '', short_code: '' })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editingDept) {
        const { error } = await supabase
          .from('departments')
          .update({ name: formData.name, short_code: formData.short_code })
          .eq('id', editingDept.id)
        if (error) throw error
        toast.success('Department updated!')
      } else {
        const { error } = await supabase
          .from('departments')
          .insert([{ name: formData.name, short_code: formData.short_code, is_active: true }])
        if (error) throw error
        toast.success('Department created!')
      }
      closeModal()
      fetchDepartments()
    } catch (error) {
      toast.error(error.message || 'Failed to save department')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (deptId) => {
    if (!confirm('Deactivate this department?')) return
    try {
      const { error } = await supabase
        .from('departments')
        .update({ is_active: false })
        .eq('id', deptId)
      if (error) throw error
      toast.success('Department deactivated!')
      fetchDepartments()
    } catch {
      toast.error('Failed to deactivate department')
    }
  }

  const filtered = departments.filter((d) =>
    d.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    d.short_code.toLowerCase().includes(searchTerm.toLowerCase())
  )

  if (loading) {
    return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>
  }

  return (
    <div className="space-y-4 sm:space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Departments</h1>
          <p className="text-gray-500 text-sm mt-1">Manage university departments</p>
        </div>
        <button
          onClick={() => openModal()}
          className="btn-primary flex items-center text-sm px-3 py-2 sm:px-4 sm:py-2"
        >
          <Plus className="w-4 h-4 sm:mr-2" />
          <span className="hidden sm:inline">Add Department</span>
        </button>
      </div>

      {/* Search */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3 sm:p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Search departments..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input-field pl-9 text-sm"
          />
        </div>
      </div>

      {/* Mobile cards view */}
      <div className="sm:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
            <Building2 className="w-10 h-10 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-500 text-sm">No departments found</p>
          </div>
        ) : (
          filtered.map((dept) => (
            <div key={dept.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center">
                  <div className="w-9 h-9 bg-primary-100 rounded-lg flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-4 h-4 text-primary-600" />
                  </div>
                  <div className="ml-3">
                    <p className="font-semibold text-gray-900 text-sm">{dept.name}</p>
                    <span className="badge badge-info text-xs mt-0.5">{dept.short_code}</span>
                  </div>
                </div>
                <div className="flex items-center space-x-2 ml-2">
                  <button onClick={() => openModal(dept)} className="p-1.5 text-primary-600 hover:bg-primary-50 rounded-lg">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(dept.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 text-xs text-gray-600">
                <div className="flex justify-between">
                  <span className="text-gray-400">HOD</span>
                  <span>{dept.hod ? `${dept.hod.title_prefix} ${dept.hod.full_name}` : 'Not assigned'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Coordinator</span>
                  <span>{dept.coordinator ? `${dept.coordinator.title_prefix} ${dept.coordinator.full_name}` : 'Not assigned'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Status</span>
                  <span className={`badge ${dept.is_active ? 'badge-success' : 'badge-gray'}`}>
                    {dept.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop table view */}
      <div className="hidden sm:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['Department', 'Code', 'HOD', 'Coordinator', 'Status', 'Actions'].map((h) => (
                  <th key={h} className={`px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider ${h === 'Actions' ? 'text-right' : 'text-left'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-6 py-12 text-center">
                    <Building2 className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                    <p className="text-gray-500">No departments found</p>
                  </td>
                </tr>
              ) : (
                filtered.map((dept) => (
                  <tr key={dept.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="w-9 h-9 bg-primary-100 rounded-lg flex items-center justify-center">
                          <Building2 className="w-4 h-4 text-primary-600" />
                        </div>
                        <span className="ml-3 text-sm font-medium text-gray-900">{dept.name}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="badge badge-info">{dept.short_code}</span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                      {dept.hod ? `${dept.hod.title_prefix} ${dept.hod.full_name}` : <span className="text-gray-400">Not assigned</span>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                      {dept.coordinator ? `${dept.coordinator.title_prefix} ${dept.coordinator.full_name}` : <span className="text-gray-400">Not assigned</span>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`badge ${dept.is_active ? 'badge-success' : 'badge-gray'}`}>
                        {dept.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      <button onClick={() => openModal(dept)} className="text-primary-600 hover:text-primary-800 mr-3">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDelete(dept.id)} className="text-red-600 hover:text-red-800">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">
                {editingDept ? 'Edit Department' : 'Add Department'}
              </h3>
              <button onClick={closeModal} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Department Name
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="input-field"
                  placeholder="e.g., Software Engineering"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Short Code
                </label>
                <input
                  type="text"
                  required
                  value={formData.short_code}
                  onChange={(e) => setFormData({ ...formData, short_code: e.target.value.toUpperCase() })}
                  className="input-field"
                  placeholder="e.g., BSE"
                  maxLength={10}
                />
              </div>
              <div className="flex space-x-3 pt-2 pb-2">
                <button type="button" onClick={closeModal} className="flex-1 btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary disabled:opacity-50">
                  {saving ? 'Saving...' : editingDept ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default DepartmentsPage
