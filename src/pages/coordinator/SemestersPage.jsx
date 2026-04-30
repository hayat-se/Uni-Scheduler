import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { Plus, Edit2, Trash2, GraduationCap, Search, X, CheckCircle } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const SemestersPage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [form, setForm] = useState({ name: '', start_date: '', end_date: '', is_active: false })

  useEffect(() => { if (profile?.department_id) fetch() }, [profile])

  const fetch = async () => {
    try {
      const { data, error } = await supabase
        .from('semesters').select('*')
        .eq('department_id', profile.department_id)
        .order('created_at', { ascending: false })
      if (error) throw error
      setSemesters(data || [])
    } catch (err) { toast.error('Failed to load semesters') }
    finally { setLoading(false) }
  }

  const openModal = (sem = null) => {
    setEditing(sem)
    setForm(sem
      ? { name: sem.name, start_date: sem.start_date, end_date: sem.end_date, is_active: sem.is_active }
      : { name: '', start_date: '', end_date: '', is_active: false })
    setShowModal(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      // If setting active, deactivate others first
      if (form.is_active) {
        await supabase.from('semesters')
          .update({ is_active: false })
          .eq('department_id', profile.department_id)
      }

      if (editing) {
        const { error } = await supabase.from('semesters')
          .update({ ...form }).eq('id', editing.id)
        if (error) throw error
        toast.success('Semester updated!')
      } else {
        const { error } = await supabase.from('semesters')
          .insert([{ ...form, department_id: profile.department_id }])
        if (error) throw error
        toast.success('Semester created!')
      }
      setShowModal(false)
      fetch()
    } catch (err) { toast.error(err.message || 'Failed to save') }
    finally { setSaving(false) }
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this semester? This will also delete all sections and timetable slots.')) return
    try {
      const { error } = await supabase.from('semesters').delete().eq('id', id)
      if (error) throw error
      toast.success('Semester deleted!')
      fetch()
    } catch { toast.error('Failed to delete semester') }
  }

  const handleSetActive = async (id) => {
    try {
      await supabase.from('semesters').update({ is_active: false }).eq('department_id', profile.department_id)
      await supabase.from('semesters').update({ is_active: true }).eq('id', id)
      toast.success('Active semester updated!')
      fetch()
    } catch { toast.error('Failed to update') }
  }

  const filtered = semesters.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()))

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Semesters</h1>
          <p className="text-gray-500 text-sm mt-1">Manage academic semesters</p>
        </div>
        <button onClick={() => openModal()} className="btn-primary flex items-center text-sm px-3 py-2 sm:px-4">
          <Plus className="w-4 h-4 sm:mr-2" /><span className="hidden sm:inline">Add Semester</span>
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input type="text" placeholder="Search semesters..." value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)} className="input-field pl-9 text-sm" />
        </div>
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <GraduationCap className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">No semesters yet</p>
            <p className="text-sm text-gray-400 mt-1">Create your first semester to start scheduling</p>
          </div>
        ) : filtered.map(sem => (
          <div key={sem.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center space-x-3 min-w-0">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                  sem.is_active ? 'bg-green-100' : 'bg-gray-100'}`}>
                  <GraduationCap className={`w-5 h-5 ${sem.is_active ? 'text-green-600' : 'text-gray-500'}`} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center space-x-2">
                    <p className="text-sm font-semibold text-gray-900">{sem.name}</p>
                    {sem.is_active && (
                      <span className="badge badge-success text-xs">Active</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {sem.start_date} → {sem.end_date}
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-2 flex-shrink-0">
                {!sem.is_active && (
                  <button onClick={() => handleSetActive(sem.id)}
                    className="text-xs text-green-600 bg-green-50 hover:bg-green-100 px-2.5 py-1.5 rounded-lg font-medium transition-colors flex items-center">
                    <CheckCircle className="w-3.5 h-3.5 mr-1" />Set Active
                  </button>
                )}
                <button onClick={() => openModal(sem)} className="p-1.5 text-primary-600 hover:bg-primary-50 rounded-lg">
                  <Edit2 className="w-4 h-4" />
                </button>
                <button onClick={() => handleDelete(sem.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">
                {editing ? 'Edit Semester' : 'Add Semester'}
              </h3>
              <button onClick={() => setShowModal(false)} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Semester Name</label>
                <input type="text" required value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="input-field" placeholder="e.g. Spring 2026" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Start Date</label>
                  <input type="date" required value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="input-field" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">End Date</label>
                  <input type="date" required value={form.end_date}
                    onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                    className="input-field" />
                </div>
              </div>
              <label className="flex items-center space-x-2 cursor-pointer">
                <input type="checkbox" checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="w-4 h-4 text-primary-600 rounded" />
                <span className="text-sm text-gray-700">Set as active semester</span>
              </label>
              <div className="flex space-x-3 pt-2 pb-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary disabled:opacity-50">
                  {saving ? 'Saving...' : editing ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default SemestersPage
