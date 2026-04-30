import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { Plus, Edit2, Trash2, BookOpen, Search, X } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const CoursesPage = () => {
  const { profile } = useAuth()
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [form, setForm] = useState({
    name: '', short_code: '', credit_hours: 3, course_type: 'theory'
  })

  useEffect(() => { if (profile?.department_id) fetchCourses() }, [profile])

  const fetchCourses = async () => {
    try {
      const { data, error } = await supabase.from('courses').select('*')
        .eq('department_id', profile.department_id).order('name')
      if (error) throw error
      setCourses(data || [])
    } catch { toast.error('Failed to load courses') }
    finally { setLoading(false) }
  }

  const openModal = (course = null) => {
    setEditing(course)
    setForm(course
      ? { name: course.name, short_code: course.short_code, credit_hours: course.credit_hours, course_type: course.course_type }
      : { name: '', short_code: '', credit_hours: 3, course_type: 'theory' })
    setShowModal(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editing) {
        const { error } = await supabase.from('courses').update(form).eq('id', editing.id)
        if (error) throw error
        toast.success('Course updated!')
      } else {
        const { error } = await supabase.from('courses')
          .insert([{ ...form, department_id: profile.department_id, is_active: true }])
        if (error) throw error
        toast.success('Course created!')
      }
      setShowModal(false)
      fetchCourses()
    } catch (err) { toast.error(err.message || 'Failed to save') }
    finally { setSaving(false) }
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this course?')) return
    try {
      const { error } = await supabase.from('courses').update({ is_active: false }).eq('id', id)
      if (error) throw error
      toast.success('Course removed!')
      fetchCourses()
    } catch { toast.error('Failed to delete') }
  }

  const filtered = courses.filter(c =>
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.short_code.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const typeColor = (type) => type === 'lab' ? 'badge-warning' : 'badge-info'
  const chColor = (ch) => ch === 1 ? 'badge-gray' : ch === 2 ? 'badge-info' : 'badge-success'

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Courses</h1>
          <p className="text-gray-500 text-sm mt-1">Manage department courses</p>
        </div>
        <button onClick={() => openModal()} className="btn-primary flex items-center text-sm px-3 py-2 sm:px-4">
          <Plus className="w-4 h-4 sm:mr-2" /><span className="hidden sm:inline">Add Course</span>
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input type="text" placeholder="Search courses..." value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)} className="input-field pl-9 text-sm" />
        </div>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
            <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">No courses yet</p>
          </div>
        ) : filtered.map(c => (
          <div key={c.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-semibold text-gray-900 text-sm">{c.name}</p>
                <p className="text-xs text-gray-500 mt-0.5">{c.short_code}</p>
              </div>
              <div className="flex space-x-1">
                <button onClick={() => openModal(c)} className="p-1.5 text-primary-600 hover:bg-primary-50 rounded-lg">
                  <Edit2 className="w-4 h-4" />
                </button>
                <button onClick={() => handleDelete(c.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="mt-2 flex space-x-2">
              <span className={`badge ${typeColor(c.course_type)} text-xs`}>{c.course_type}</span>
              <span className={`badge ${chColor(c.credit_hours)} text-xs`}>{c.credit_hours} CH</span>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              {['Course', 'Code', 'Type', 'Credit Hours', 'Actions'].map(h => (
                <th key={h} className={`px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider ${h === 'Actions' ? 'text-right' : 'text-left'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {filtered.length === 0 ? (
              <tr><td colSpan="5" className="px-6 py-12 text-center">
                <BookOpen className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <p className="text-gray-500">No courses yet</p>
              </td></tr>
            ) : filtered.map(c => (
              <tr key={c.id} className="hover:bg-gray-50">
                <td className="px-6 py-4">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
                      <BookOpen className="w-4 h-4 text-purple-600" />
                    </div>
                    <span className="text-sm font-medium text-gray-900">{c.name}</span>
                  </div>
                </td>
                <td className="px-6 py-4"><span className="badge badge-gray">{c.short_code}</span></td>
                <td className="px-6 py-4"><span className={`badge ${typeColor(c.course_type)}`}>{c.course_type}</span></td>
                <td className="px-6 py-4"><span className={`badge ${chColor(c.credit_hours)}`}>{c.credit_hours} CH</span></td>
                <td className="px-6 py-4 text-right">
                  <button onClick={() => openModal(c)} className="text-primary-600 hover:text-primary-800 mr-3"><Edit2 className="w-4 h-4" /></button>
                  <button onClick={() => handleDelete(c.id)} className="text-red-500 hover:text-red-700"><Trash2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-6 py-3 border-t border-gray-100 text-xs text-gray-500">{filtered.length} course{filtered.length !== 1 ? 's' : ''}</div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">{editing ? 'Edit Course' : 'Add Course'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Course Name</label>
                <input type="text" required value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="input-field" placeholder="e.g. Software Design & Architecture" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Short Code</label>
                  <input type="text" required value={form.short_code}
                    onChange={(e) => setForm({ ...form, short_code: e.target.value.toUpperCase() })}
                    className="input-field" placeholder="e.g. SDA" maxLength={10} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Credit Hours</label>
                  <select value={form.credit_hours}
                    onChange={(e) => setForm({ ...form, credit_hours: parseInt(e.target.value) })}
                    className="input-field">
                    <option value={1}>1 CH</option>
                    <option value={2}>2 CH</option>
                    <option value={3}>3 CH</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Course Type</label>
                <div className="grid grid-cols-2 gap-3">
                  {['theory', 'lab'].map(type => (
                    <button key={type} type="button"
                      onClick={() => setForm({ ...form, course_type: type })}
                      className={`py-2.5 rounded-lg text-sm font-medium border-2 transition-colors capitalize ${
                        form.course_type === type
                          ? 'border-primary-500 bg-primary-50 text-primary-700'
                          : 'border-gray-200 text-gray-600 hover:border-gray-300'
                      }`}>
                      {type}
                    </button>
                  ))}
                </div>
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

export default CoursesPage
