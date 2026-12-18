import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { BookOpen, Plus, Trash2, Search, X, AlertTriangle } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const CourseAssignmentPage = () => {
  const { profile } = useAuth()
  const [assignments, setAssignments] = useState([])
  const [courses, setCourses] = useState([])
  const [teachers, setTeachers] = useState([])
  const [sections, setSections] = useState([])
  const [groups, setGroups] = useState([]) // special and prerequisite groups of the semester
  const [semesters, setSemesters] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [formData, setFormData] = useState({
    course_id: '',
    teacher_id: '',
    section_id: '',
    special_group_id: '',
  })
  const [availabilityWarning, setAvailabilityWarning] = useState(false)

  useEffect(() => {
    if (profile?.department_id) {
      fetchSemesters()
      fetchCourses()
      fetchTeachers()
    }
  }, [profile])

  useEffect(() => {
    if (selectedSemester) {
      fetchSections()
      fetchGroups()
      fetchAssignments()
    }
  }, [selectedSemester])

  // Check teacher availability when teacher changes
  useEffect(() => {
    if (formData.teacher_id && formData.section_id && selectedSemester) {
      checkTeacherAvailability()
    }
  }, [formData.teacher_id])

  const fetchSemesters = async () => {
    try {
      const { data } = await supabase
        .from('semesters')
        .select('id, name')
        .eq('department_id', profile.department_id)
        .order('created_at', { ascending: false })
      setSemesters(data || [])
      if (data?.length > 0) setSelectedSemester(data[0].id)
    } catch (err) {
      console.error('fetchSemesters:', err)
    } finally {
      setLoading(false)
    }
  }

  const fetchCourses = async () => {
    const { data } = await supabase
      .from('courses')
      .select('id, name, short_code, credit_hours, course_type')
      .eq('department_id', profile.department_id)
      .eq('is_active', true)
      .order('name')
    setCourses(data || [])
  }

  const fetchTeachers = async () => {
    const { data } = await supabase
      .from('users')
      .select('id, full_name, title_prefix')
      .eq('department_id', profile.department_id)
      .eq('role', 'teacher')
      .eq('is_active', true)
      .order('full_name')
    setTeachers(data || [])
  }

  const fetchSections = async () => {
    const { data } = await supabase
      .from('sections')
      .select('id, name, semester_number')
      .eq('semester_id', selectedSemester)
      .order('name')
    setSections(data || [])
  }

  const fetchGroups = async () => {
    const { data } = await supabase
      .from('special_groups')
      .select('id, name, type, section_id, student_count')
      .eq('semester_id', selectedSemester)
      .order('name')
    setGroups(data || [])
  }

  const fetchAssignments = async () => {
    setLoading(true)
    try {
      // Fetch assignments without nested joins
      const { data, error } = await supabase
        .from('course_assignments')
        .select('id, created_at, course_id, teacher_id, section_id, special_group_id')
        .eq('semester_id', selectedSemester)

      if (error) throw error

      if (!data || data.length === 0) {
        setAssignments([])
        return
      }

      // Collect unique IDs
      const courseIds  = [...new Set(data.map(a => a.course_id).filter(Boolean))]
      const teacherIds = [...new Set(data.map(a => a.teacher_id).filter(Boolean))]
      const sectionIds = [...new Set(data.map(a => a.section_id).filter(Boolean))]
      const groupIds   = [...new Set(data.map(a => a.special_group_id).filter(Boolean))]

      // Fetch all in parallel
      const [coursesRes, teachersRes, sectionsRes, groupsRes] = await Promise.all([
        courseIds.length > 0
          ? supabase.from('courses').select('id, name, short_code, credit_hours, course_type').in('id', courseIds)
          : { data: [] },
        teacherIds.length > 0
          ? supabase.from('users').select('id, full_name, title_prefix').in('id', teacherIds)
          : { data: [] },
        sectionIds.length > 0
          ? supabase.from('sections').select('id, name').in('id', sectionIds)
          : { data: [] },
        groupIds.length > 0
          ? supabase.from('special_groups').select('id, name, type').in('id', groupIds)
          : { data: [] },
      ])

      const coursesMap  = {}
      const teachersMap = {}
      const sectionsMap = {}
      ;(coursesRes.data  || []).forEach(c => { coursesMap[c.id]  = c })
      ;(teachersRes.data || []).forEach(t => { teachersMap[t.id] = t })
      ;(sectionsRes.data || []).forEach(s => { sectionsMap[s.id] = s })
      const groupsMap = Object.fromEntries((groupsRes.data || []).map(g => [g.id, g]))

      const enriched = data.map(a => ({
        ...a,
        course:  coursesMap[a.course_id]   || null,
        teacher: teachersMap[a.teacher_id] || null,
        section: sectionsMap[a.section_id] || null,
        group:   groupsMap[a.special_group_id] || null,
      }))

      setAssignments(enriched)
    } catch (err) {
      console.error('fetchAssignments:', err)
      setAssignments([])
    } finally {
      setLoading(false)
    }
  }

  const checkTeacherAvailability = async () => {
    // Check if teacher already has many assignments this semester
    const { count } = await supabase
      .from('course_assignments')
      .select('*', { count: 'exact', head: true })
      .eq('teacher_id', formData.teacher_id)
      .eq('semester_id', selectedSemester)
    setAvailabilityWarning((count || 0) >= 3)
  }

  const handleAssign = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      // The same course once for the whole section, and once per group
      let duplicateQuery = supabase
        .from('course_assignments')
        .select('id')
        .eq('course_id', formData.course_id)
        .eq('section_id', formData.section_id)
        .eq('semester_id', selectedSemester)
      duplicateQuery = formData.special_group_id
        ? duplicateQuery.eq('special_group_id', formData.special_group_id)
        : duplicateQuery.is('special_group_id', null)
      const { data: existing, error: duplicateError } = await duplicateQuery.limit(1)
      if (duplicateError) throw duplicateError

      if (existing?.length) {
        toast.error(formData.special_group_id
          ? 'This course is already assigned to this group'
          : 'This course is already assigned to this section')
        return
      }

      const { error } = await supabase
        .from('course_assignments')
        .insert([{
          course_id: formData.course_id,
          teacher_id: formData.teacher_id,
          section_id: formData.section_id,
          special_group_id: formData.special_group_id || null,
          semester_id: selectedSemester,
          assigned_by: profile.id,
        }])

      if (error) throw error

      toast.success('Course assigned successfully!')
      setShowModal(false)
      setFormData({ course_id: '', teacher_id: '', section_id: '', special_group_id: '' })
      setAvailabilityWarning(false)
      fetchAssignments()
    } catch (err) {
      toast.error(err.message || 'Failed to assign course')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('Remove this course assignment?')) return
    try {
      const { error } = await supabase
        .from('course_assignments')
        .delete()
        .eq('id', id)
      if (error) throw error
      toast.success('Assignment removed!')
      fetchAssignments()
    } catch {
      toast.error('Failed to remove assignment')
    }
  }

  const filtered = assignments.filter(a =>
    a.course?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    a.teacher?.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    a.section?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    a.group?.name?.toLowerCase().includes(searchTerm.toLowerCase())
  )
  const sectionGroups = groups.filter(g => g.section_id === formData.section_id)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Course Assignment</h1>
          <p className="text-gray-500 text-sm mt-1">Assign courses to teachers for each section</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="btn-primary flex items-center text-sm px-3 py-2 sm:px-4"
        >
          <Plus className="w-4 h-4 sm:mr-2" />
          <span className="hidden sm:inline">Assign Course</span>
        </button>
      </div>

      {/* Semester + Search */}
      {semesters.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-600 font-medium">No semesters found</p>
          <p className="text-sm text-gray-400 mt-1">
            The Coordinator needs to create a semester before courses can be assigned
          </p>
        </div>
      ) : (
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Semester</label>
            <select
              value={selectedSemester}
              onChange={(e) => setSelectedSemester(e.target.value)}
              className="input-field"
            >
              {semesters.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Search course, teacher, section..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-field pl-9 text-sm"
              />
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Assignments */}
      {loading ? (
        <div className="flex items-center justify-center h-48"><LoadingSpinner size="lg" /></div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">No course assignments yet</p>
          <p className="text-sm text-gray-400 mt-1">Click &quot;Assign Course&quot; to get started</p>
        </div>
      ) : (
        <>
          {/* Mobile cards */}
          <div className="sm:hidden space-y-3">
            {filtered.map(a => (
              <div key={a.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-semibold text-gray-900 text-sm">{a.course?.name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{a.course?.short_code} · {a.course?.credit_hours} CH · {a.course?.course_type}</p>
                  </div>
                  <button onClick={() => handleDelete(a.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="mt-3 space-y-1 text-xs text-gray-600">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Teacher</span>
                    <span>{a.teacher?.title_prefix} {a.teacher?.full_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Section</span>
                    <span>{a.section?.name}{a.group ? ` · ${a.group.name}` : ''}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {['Course', 'Type', 'Teacher', 'Section', 'Actions'].map(h => (
                    <th key={h} className={`px-6 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider ${h === 'Actions' ? 'text-right' : 'text-left'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filtered.map(a => (
                  <tr key={a.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4">
                      <p className="text-sm font-medium text-gray-900">{a.course?.name}</p>
                      <p className="text-xs text-gray-500">{a.course?.short_code} · {a.course?.credit_hours} CH</p>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`badge ${a.course?.course_type === 'lab' ? 'badge-warning' : 'badge-info'}`}>
                        {a.course?.course_type}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700">
                      {a.teacher?.title_prefix} {a.teacher?.full_name}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700">
                      {a.section?.name}
                      {a.group && <span className="ml-2 badge badge-gray text-xs">{a.group.name}</span>}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button onClick={() => handleDelete(a.id)} className="text-red-500 hover:text-red-700">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-6 py-3 border-t border-gray-100 text-xs text-gray-500">
              {filtered.length} assignment{filtered.length !== 1 ? 's' : ''}
            </div>
          </div>
        </>
      )}

      {/* Assign Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">Assign Course</h3>
              <button onClick={() => { setShowModal(false); setAvailabilityWarning(false) }} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAssign} className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Course</label>
                <select
                  required
                  value={formData.course_id}
                  onChange={(e) => setFormData({ ...formData, course_id: e.target.value })}
                  className="input-field"
                >
                  <option value="">Select course</option>
                  {courses.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.short_code}) — {c.credit_hours} CH
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Teacher</label>
                <select
                  required
                  value={formData.teacher_id}
                  onChange={(e) => setFormData({ ...formData, teacher_id: e.target.value })}
                  className="input-field"
                >
                  <option value="">Select teacher</option>
                  {teachers.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.title_prefix} {t.full_name}
                    </option>
                  ))}
                </select>
                {availabilityWarning && (
                  <div className="mt-2 flex items-center text-xs text-yellow-700 bg-yellow-50 px-3 py-2 rounded-lg">
                    <AlertTriangle className="w-3.5 h-3.5 mr-1.5 flex-shrink-0" />
                    This teacher already has 3+ assignments this semester
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Section</label>
                <select
                  required
                  value={formData.section_id}
                  onChange={(e) => setFormData({ ...formData, section_id: e.target.value, special_group_id: '' })}
                  className="input-field"
                >
                  <option value="">Select section</option>
                  {sections.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              {sectionGroups.length > 0 && (
                <div>
                  <label htmlFor="assign-group" className="block text-sm font-medium text-gray-700 mb-1.5">Taught to</label>
                  <select
                    id="assign-group"
                    value={formData.special_group_id}
                    onChange={(e) => setFormData({ ...formData, special_group_id: e.target.value })}
                    className="input-field"
                  >
                    <option value="">The whole section</option>
                    {sectionGroups.map(g => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.type === 'prerequisite' ? 'prerequisite' : 'special course'}{g.student_count ? `, ${g.student_count} students` : ''})
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-500 mt-1">A group&apos;s classes may run at the same time as another group&apos;s.</p>
                </div>
              )}

              <div className="flex space-x-3 pt-2 pb-2">
                <button type="button" onClick={() => { setShowModal(false); setAvailabilityWarning(false) }} className="flex-1 btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary disabled:opacity-50">
                  {saving ? 'Assigning...' : 'Assign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default CourseAssignmentPage
