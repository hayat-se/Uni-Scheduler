import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { Plus, Edit2, Trash2, UsersRound, X, AlertTriangle, Info } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const TYPES = {
  special_course: { label: 'Special course', className: 'badge-info' },
  prerequisite: { label: 'Prerequisite', className: 'badge-warning' },
}
const EMPTY_FORM = { name: '', type: 'special_course', section_id: '', student_count: '', source_semester: '' }

// Special-course and prerequisite groups. A group is part of one section: the
// HOD assigns courses to it, and its classes may run at the same time as
// another group's classes in that section.
const GroupsPage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [sections, setSections] = useState([])
  const [groups, setGroups] = useState([])
  const [courseCounts, setCourseCounts] = useState({})
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(null)       // null | { group }  (group null when adding)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(null) // group to delete

  useEffect(() => { if (profile?.department_id) fetchSemesters() }, [profile])
  useEffect(() => { if (selectedSemester) fetchGroups() }, [selectedSemester])

  const fetchSemesters = async () => {
    const { data } = await supabase.from('semesters').select('id, name')
      .eq('department_id', profile.department_id).order('created_at', { ascending: false })
    setSemesters(data || [])
    if (data?.length) setSelectedSemester(data[0].id)
    else setLoading(false)
  }

  const fetchGroups = async () => {
    setLoading(true)
    try {
      const [sectionsRes, groupsRes] = await Promise.all([
        supabase.from('sections').select('id, name, semester_number').eq('semester_id', selectedSemester).order('name'),
        supabase.from('special_groups').select('id, name, type, section_id, student_count, source_semester')
          .eq('semester_id', selectedSemester).order('name'),
      ])
      if (sectionsRes.error) throw sectionsRes.error
      if (groupsRes.error) throw groupsRes.error
      const list = groupsRes.data || []
      setSections(sectionsRes.data || [])
      setGroups(list)

      const counts = {}
      if (list.length) {
        const { data, error } = await supabase.from('course_assignments').select('special_group_id')
          .in('special_group_id', list.map(g => g.id))
        if (error) throw error
        ;(data || []).forEach(a => { counts[a.special_group_id] = (counts[a.special_group_id] || 0) + 1 })
      }
      setCourseCounts(counts)
    } catch (err) {
      console.error('fetchGroups:', err)
      toast.error('Failed to load groups')
    } finally {
      setLoading(false)
    }
  }

  const openModal = (group = null) => {
    setForm(group
      ? {
          name: group.name,
          type: group.type,
          section_id: group.section_id || '',
          student_count: group.student_count ?? '',
          source_semester: group.source_semester ?? '',
        }
      : { ...EMPTY_FORM, section_id: sections[0]?.id || '' })
    setModal({ group })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const values = {
      name: form.name.trim(),
      type: form.type,
      section_id: form.section_id,
      student_count: form.student_count === '' ? null : Number(form.student_count),
      source_semester: form.source_semester === '' ? null : Number(form.source_semester),
    }
    if (!values.name || !values.section_id) {
      toast.error('Enter a name and choose a section')
      return
    }
    setSaving(true)
    try {
      const { error } = modal.group
        ? await supabase.from('special_groups').update(values).eq('id', modal.group.id)
        : await supabase.from('special_groups').insert([{ ...values, department_id: profile.department_id, semester_id: selectedSemester }])
      if (error) {
        if (error.code === '23505') throw new Error('This section already has a group with that name')
        if (error.code === '23514') throw new Error('A group has 10 to 25 students')
        if (error.code === '23503') throw new Error('Courses are assigned to this group, so it cannot move to another section')
        throw error
      }
      toast.success(modal.group ? 'Group updated' : 'Group created')
      setModal(null)
      fetchGroups()
    } catch (err) {
      toast.error(err.message || 'Failed to save the group')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    const group = deleting
    setSaving(true)
    try {
      const { error } = await supabase.from('special_groups').delete().eq('id', group.id)
      if (error) throw error
      toast.success(`${group.name} deleted`)
      setDeleting(null)
      fetchGroups()
    } catch (err) {
      toast.error(err.message || 'Failed to delete the group')
    } finally {
      setSaving(false)
    }
  }

  const sectionName = (id) => sections.find(s => s.id === id)?.name || '—'
  const lockedSection = modal?.group && (courseCounts[modal.group.id] || 0) > 0

  if (loading && semesters.length === 0) {
    return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Groups</h1>
          <p className="text-gray-500 text-sm mt-1">Special-course and prerequisite groups within a section</p>
        </div>
        <button onClick={() => openModal()} disabled={!selectedSemester || sections.length === 0}
          className="btn-primary flex items-center text-sm px-3 py-2 sm:px-4 disabled:opacity-50">
          <Plus className="w-4 h-4 sm:mr-2" /><span className="hidden sm:inline">Add Group</span>
        </button>
      </div>

      <div className="flex items-start space-x-2 bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-3 text-sm">
        <Info className="w-4 h-4 mt-0.5 flex-shrink-0" />
        <span>
          Students of a group follow their section&apos;s timetable, plus the courses the HOD assigns to the group.
          Classes of two different groups may run at the same time; a group&apos;s class never overlaps a class of the whole section.
        </span>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3 sm:p-4">
        <label htmlFor="groups-semester" className="block text-sm font-medium text-gray-700 mb-1.5">Semester</label>
        {semesters.length === 0 ? (
          <p className="text-sm text-gray-400 py-2">No semesters yet — create one first</p>
        ) : (
          <select id="groups-semester" value={selectedSemester} onChange={(e) => setSelectedSemester(e.target.value)} className="input-field sm:max-w-xs">
            {semesters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48"><LoadingSpinner size="lg" /></div>
      ) : sections.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <UsersRound className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">No sections in this semester</p>
          <p className="text-sm text-gray-400 mt-1">Create sections first; each group belongs to one section</p>
        </div>
      ) : groups.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <UsersRound className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">No groups yet</p>
          <p className="text-sm text-gray-400 mt-1">e.g. &quot;Elective A&quot; for students taking a special course</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {['Group', 'Type', 'Section', 'Students', 'From semester', 'Courses', 'Actions'].map(h => (
                    <th key={h} className={`px-5 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider ${h === 'Actions' ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {groups.map(g => (
                  <tr key={g.id} className="hover:bg-gray-50">
                    <td className="px-5 py-3 text-sm font-medium text-gray-900">{g.name}</td>
                    <td className="px-5 py-3"><span className={`badge ${TYPES[g.type]?.className || 'badge-gray'}`}>{TYPES[g.type]?.label || g.type}</span></td>
                    <td className="px-5 py-3 text-sm text-gray-700">{sectionName(g.section_id)}</td>
                    <td className="px-5 py-3 text-sm text-gray-700">{g.student_count ?? '—'}</td>
                    <td className="px-5 py-3 text-sm text-gray-700">{g.source_semester ?? '—'}</td>
                    <td className="px-5 py-3 text-sm text-gray-700">{courseCounts[g.id] || 0}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button onClick={() => openModal(g)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg" aria-label={`Edit ${g.name}`}>
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => setDeleting(g)} className="p-2 text-red-500 hover:bg-red-50 rounded-lg" aria-label={`Delete ${g.name}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md" role="dialog" aria-modal="true" aria-labelledby="group-title">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 id="group-title" className="text-base font-semibold text-gray-900">{modal.group ? 'Edit Group' : 'Add Group'}</h3>
              <button onClick={() => setModal(null)} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg" aria-label="Close"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
              <div>
                <label htmlFor="group-name" className="block text-sm font-medium text-gray-700 mb-1.5">Name</label>
                <input id="group-name" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="input-field" placeholder="e.g. Elective A" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="group-type" className="block text-sm font-medium text-gray-700 mb-1.5">Type</label>
                  <select id="group-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="input-field">
                    <option value="special_course">Special course</option>
                    <option value="prerequisite">Prerequisite</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="group-section" className="block text-sm font-medium text-gray-700 mb-1.5">Section</label>
                  <select id="group-section" required value={form.section_id} disabled={lockedSection}
                    onChange={(e) => setForm({ ...form, section_id: e.target.value })} className="input-field disabled:bg-gray-50">
                    <option value="">Select</option>
                    {sections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              {lockedSection && (
                <p className="text-xs text-gray-500 -mt-2">Courses are assigned to this group, so its section cannot change.</p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="group-students" className="block text-sm font-medium text-gray-700 mb-1.5">Students</label>
                  <input id="group-students" type="number" min={10} max={25} value={form.student_count}
                    onChange={(e) => setForm({ ...form, student_count: e.target.value })} className="input-field" placeholder="10–25" />
                </div>
                <div>
                  <label htmlFor="group-source" className="block text-sm font-medium text-gray-700 mb-1.5">From semester</label>
                  <input id="group-source" type="number" min={1} max={8} value={form.source_semester}
                    onChange={(e) => setForm({ ...form, source_semester: e.target.value })} className="input-field" placeholder="optional" />
                </div>
              </div>
              <div className="flex space-x-3 pt-2 pb-2">
                <button type="button" onClick={() => setModal(null)} className="flex-1 btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 btn-primary disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleting && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-4" role="alertdialog" aria-modal="true" aria-labelledby="delete-group-title">
            <div className="flex items-start space-x-3">
              <AlertTriangle className="w-6 h-6 text-red-500 flex-shrink-0" />
              <div>
                <h3 id="delete-group-title" className="text-base font-semibold text-gray-900">Delete {deleting.name}?</h3>
                <p className="text-sm text-gray-600 mt-1">
                  {courseCounts[deleting.id]
                    ? `Its ${courseCounts[deleting.id]} course assignment${courseCounts[deleting.id] === 1 ? '' : 's'} and their classes in the timetable are deleted too.`
                    : 'No courses are assigned to this group.'}
                </p>
              </div>
            </div>
            <div className="flex space-x-3">
              <button onClick={() => setDeleting(null)} className="flex-1 btn-secondary" disabled={saving}>Cancel</button>
              <button onClick={handleDelete} className="flex-1 btn-danger disabled:opacity-50" disabled={saving}>{saving ? 'Deleting…' : 'Delete'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default GroupsPage
