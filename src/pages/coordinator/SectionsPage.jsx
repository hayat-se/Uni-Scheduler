import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { Plus, Edit2, Trash2, Layers, Search, X } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const SectionsPage = () => {
  const { profile } = useAuth()
  const [sections, setSections] = useState([])
  const [semesters, setSemesters] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [form, setForm] = useState({ name: '', semester_number: 1, semester_id: '' })

  useEffect(() => { if (profile?.department_id) fetchSemesters() }, [profile])
  useEffect(() => { if (selectedSemester) fetchSections() }, [selectedSemester])

  const fetchSemesters = async () => {
    const { data } = await supabase.from('semesters').select('id, name')
      .eq('department_id', profile.department_id).order('created_at', { ascending: false })
    setSemesters(data || [])
    if (data?.length > 0) setSelectedSemester(data[0].id)
    else setLoading(false)
  }

  const fetchSections = async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase.from('sections').select('*')
        .eq('semester_id', selectedSemester).order('name')
      if (error) throw error
      setSections(data || [])
    } catch { toast.error('Failed to load sections') }
    finally { setLoading(false) }
  }

  const openModal = (sec = null) => {
    setEditing(sec)
    setForm(sec
      ? { name: sec.name, semester_number: sec.semester_number, semester_id: sec.semester_id }
      : { name: '', semester_number: 1, semester_id: selectedSemester })
    setShowModal(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) {
        const { error } = await supabase.from('sections').update(form).eq('id', editing.id)
        if (error) throw error
        toast.success('Section updated!')
      } else {
        const { error } = await supabase.from('sections')
          .insert([{ ...form, department_id: profile.department_id }])
        if (error) throw error
        toast.success('Section created!')
      }
      setShowModal(false)
      fetchSections()
    } catch (err) { toast.error(err.message || 'Failed to save') }
    finally { setSaving(false) }
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this section?')) return
    try {
      const { error } = await supabase.from('sections').delete().eq('id', id)
      if (error) throw error
      toast.success('Section deleted!')
      fetchSections()
    } catch { toast.error('Failed to delete') }
  }

  const filtered = sections.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()))

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Sections</h1>
          <p className="text-gray-500 text-sm mt-1">Manage student sections per semester</p>
        </div>
        <button onClick={() => openModal()} disabled={!selectedSemester}
          className="btn-primary flex items-center text-sm px-3 py-2 sm:px-4 disabled:opacity-50">
          <Plus className="w-4 h-4 sm:mr-2" /><span className="hidden sm:inline">Add Section</span>
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3 sm:p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Semester</label>
            {semesters.length === 0 ? (
              <p className="text-sm text-gray-400 py-2">No semesters yet — create one first</p>
            ) : (
              <select value={selectedSemester} onChange={(e) => setSelectedSemester(e.target.value)} className="input-field">
                {semesters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
              <input type="text" placeholder="Search sections..." value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)} className="input-field pl-9 text-sm" />
            </div>
          </div>
        </div>
      </div>

      {semesters.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Layers className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">No semesters found</p>
          <p className="text-sm text-gray-400 mt-1">Create a semester first, then add sections</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Layers className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">No sections yet</p>
          <p className="text-sm text-gray-400 mt-1">e.g. BSE 4A, BSE 4B, BSE 6A</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['Section Name', 'Semester No.', 'Actions'].map(h => (
                  <th key={h} className={`px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider ${h === 'Actions' ? 'text-right' : 'text-left'}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filtered.map(sec => (
                <tr key={sec.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
                        <Layers className="w-4 h-4 text-blue-600" />
                      </div>
                      <span className="text-sm font-medium text-gray-900">{sec.name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="badge badge-info">Semester {sec.semester_number}</span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button onClick={() => openModal(sec)} className="text-primary-600 hover:text-primary-800 mr-3">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDelete(sec.id)} className="text-red-500 hover:text-red-700">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-6 py-3 border-t border-gray-100 text-xs text-gray-500">
            {filtered.length} section{filtered.length !== 1 ? 's' : ''}
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">{editing ? 'Edit Section' : 'Add Section'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Section Name</label>
                <input type="text" required value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="input-field" placeholder="e.g. BSE 4A" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Semester Number</label>
                <select value={form.semester_number}
                  onChange={(e) => setForm({ ...form, semester_number: parseInt(e.target.value) })}
                  className="input-field">
                  {[1,2,3,4,5,6,7,8].map(n => <option key={n} value={n}>Semester {n}</option>)}
                </select>
              </div>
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

export default SectionsPage
