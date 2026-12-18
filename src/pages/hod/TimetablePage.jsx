import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { CheckCircle, XCircle, Clock, Eye, CalendarDays, Download } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'
import { DAYS, COURSE_COLORS, dayLabel, slotRangeLabel } from '../../lib/timetable'
import TimetableGrid from '../../components/TimetableGrid'
import { exportTimetablePdf, courseTableRows, pdfDate } from '../../lib/pdfExport'

const TimetablePage = () => {
  const { profile } = useAuth()
  const [searchParams] = useSearchParams()
  const [semesters, setSemesters] = useState([])
  const [sections, setSections] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [selectedSection, setSelectedSection] = useState('')
  const [timetableSlots, setTimetableSlots] = useState([])
  const [pendingChanges, setPendingChanges] = useState([])
  // ?tab=changes (from a "change awaiting approval" notification) opens the review list
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') === 'changes' ? 'changes' : 'timetable')
  const [loading, setLoading] = useState(false)
  const [reviewModal, setReviewModal] = useState(null) // change being reviewed
  const [reviewNote, setReviewNote] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [colorMap, setColorMap] = useState({})

  useEffect(() => {
    if (profile?.department_id) {
      fetchSemesters()
      fetchPendingChanges()
    }
  }, [profile])

  // A notification clicked while this page is already open
  useEffect(() => {
    if (searchParams.get('tab') === 'changes') {
      setActiveTab('changes')
      if (profile?.department_id) fetchPendingChanges()
    }
  }, [searchParams])

  useEffect(() => {
    if (selectedSemester) fetchSections()
  }, [selectedSemester])

  useEffect(() => {
    if (selectedSection) fetchTimetable()
  }, [selectedSection])

  const fetchSemesters = async () => {
    try {
      const { data } = await supabase
        .from('semesters')
        .select('id, name, start_date, end_date')
        .eq('department_id', profile.department_id)
        .order('created_at', { ascending: false })
      setSemesters(data || [])
      
      // Check if there's a section in URL query parameter
      const sectionFromUrl = searchParams.get('section')
      
      if (sectionFromUrl && data && data.length > 0) {
        // Find which semester this section belongs to
        const { data: sectionData } = await supabase
          .from('sections')
          .select('semester_id')
          .eq('id', sectionFromUrl)
          .single()
        
        if (sectionData?.semester_id) {
          // Check if this semester exists in our list
          const semesterExists = data.find(s => s.id === sectionData.semester_id)
          if (semesterExists) {
            setSelectedSemester(sectionData.semester_id)
            return // fetchSections will be called by useEffect
          }
        }
      }
      
      // Default to most recent semester
      if (data?.length > 0) {
        setSelectedSemester(data[0].id)
      }
    } catch (err) {
      console.error('fetchSemesters:', err)
    }
  }

  const fetchSections = async () => {
    try {
      const { data } = await supabase
        .from('sections')
        .select('id, name')
        .eq('semester_id', selectedSemester)
        .order('name')
      setSections(data || [])
      
      // Check if there's a section in URL query parameter
      const sectionFromUrl = searchParams.get('section')
      
      if (sectionFromUrl && data && data.length > 0) {
        // Check if this section exists in the current semester
        const sectionExists = data.find(s => s.id === sectionFromUrl)
        if (sectionExists) {
          setSelectedSection(sectionFromUrl)
        } else {
          // Section not in this semester, default to first section
          setSelectedSection(data[0].id)
        }
      } else if (data?.length > 0) {
        setSelectedSection(data[0].id)
      } else {
        setSelectedSection('')
      }
    } catch (err) {
      console.error('fetchSections:', err)
    }
  }

  const fetchTimetable = async () => {
    if (!selectedSection) {
      setTimetableSlots([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('timetable_slots')
        .select('id, day, start_slot, end_slot, slot_type, is_published, room_id, course_assignment_id, special_group_id')
        .eq('section_id', selectedSection)
        .eq('is_published', true)

      if (error) throw error

      if (!data || data.length === 0) {
        setTimetableSlots([])
        return
      }

      // Fetch rooms separately
      const roomIds = [...new Set(data.map(s => s.room_id).filter(Boolean))]
      let roomsMap = {}
      if (roomIds.length > 0) {
        const { data: rooms } = await supabase
          .from('rooms')
          .select('id, room_number, type')
          .in('id', roomIds)
        ;(rooms || []).forEach(r => { roomsMap[r.id] = r })
      }

      // Fetch course assignments separately
      const assignmentIds = [...new Set(data.map(s => s.course_assignment_id).filter(Boolean))]
      let assignmentsMap = {}
      if (assignmentIds.length > 0) {
        const { data: assignments } = await supabase
          .from('course_assignments')
          .select('id, teacher_id, course_id, special_group_id')
          .in('id', assignmentIds)

        // Fetch teachers and courses
        const teacherIds = [...new Set((assignments || []).map(a => a.teacher_id).filter(Boolean))]
        const courseIds  = [...new Set((assignments || []).map(a => a.course_id).filter(Boolean))]

        let teachersMap = {}
        let coursesMap  = {}
        let groupsMap   = {}

        if (teacherIds.length > 0) {
          const { data: teachers } = await supabase
            .from('users')
            .select('id, full_name, title_prefix')
            .in('id', teacherIds)
          ;(teachers || []).forEach(t => { teachersMap[t.id] = t })
        }

        if (courseIds.length > 0) {
          const { data: courses } = await supabase
            .from('courses')
            .select('id, name, short_code, course_type')
            .in('id', courseIds)
          ;(courses || []).forEach(c => { coursesMap[c.id] = c })
        }

        const groupIds = [...new Set((assignments || []).map(a => a.special_group_id).filter(Boolean))]
        if (groupIds.length > 0) {
          const { data: groups } = await supabase
            .from('special_groups')
            .select('id, name')
            .in('id', groupIds)
          ;(groups || []).forEach(g => { groupsMap[g.id] = g })
        }

        ;(assignments || []).forEach(a => {
          assignmentsMap[a.id] = {
            ...a,
            teacher: teachersMap[a.teacher_id] || null,
            course:  coursesMap[a.course_id]   || null,
            group:   groupsMap[a.special_group_id] || null,
          }
        })
      }

      // Enrich slots
      const enriched = data.map(s => ({
        ...s,
        room: roomsMap[s.room_id] || null,
        course_assignment: assignmentsMap[s.course_assignment_id] || null,
      }))

      // Build color map
      const uniqueCodes = [...new Set(enriched.map(s => s.course_assignment?.course?.short_code).filter(Boolean))]
      const map = {}
      uniqueCodes.forEach((c, i) => { map[c] = COURSE_COLORS[i % COURSE_COLORS.length] })
      setColorMap(map)
      setTimetableSlots(enriched)
    } catch (err) {
      console.error('fetchTimetable:', err)
      setTimetableSlots([])
    } finally {
      setLoading(false)
    }
  }

  // Pending timetable change requests from the Coordinator, with the course,
  // teacher, room and section names needed to review them
  const fetchPendingChanges = async () => {
    try {
      const { data, error } = await supabase
        .from('timetable_changes')
        .select('id, change_type, section_id, old_values, new_values, created_at, changed_by, timetable_slot_id')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })

      if (error) throw error
      if (!data?.length) {
        setPendingChanges([])
        return
      }

      const values = data.flatMap(c => [c.old_values, c.new_values, ...(c.new_values?.slots || [])]).filter(Boolean)
      const unique = (list) => [...new Set(list.filter(Boolean))]
      const userIds = unique(data.map(c => c.changed_by))
      const sectionIds = unique(data.map(c => c.section_id))
      const assignmentIds = unique(values.map(v => v.course_assignment_id))
      const roomIds = unique(values.map(v => v.room_id))

      const [usersRes, sectionsRes, assignmentsRes, roomsRes] = await Promise.all([
        userIds.length ? supabase.from('users').select('id, full_name, title_prefix').in('id', userIds) : { data: [] },
        sectionIds.length ? supabase.from('sections').select('id, name').in('id', sectionIds) : { data: [] },
        assignmentIds.length ? supabase.from('course_assignments').select('id, course_id, teacher_id').in('id', assignmentIds) : { data: [] },
        roomIds.length ? supabase.from('rooms').select('id, room_number').in('id', roomIds) : { data: [] },
      ])
      const assignments = assignmentsRes.data || []
      const courseIds = unique(assignments.map(a => a.course_id))
      const teacherIds = unique(assignments.map(a => a.teacher_id))
      const [coursesRes, teachersRes] = await Promise.all([
        courseIds.length ? supabase.from('courses').select('id, name, short_code').in('id', courseIds) : { data: [] },
        teacherIds.length ? supabase.from('users').select('id, full_name, title_prefix').in('id', teacherIds) : { data: [] },
      ])

      const byId = (rows) => Object.fromEntries((rows || []).map(r => [r.id, r]))
      const users = byId(usersRes.data)
      const sectionsById = byId(sectionsRes.data)
      const rooms = byId(roomsRes.data)
      const courses = byId(coursesRes.data)
      const teachers = byId(teachersRes.data)
      const assignmentsById = byId(assignments)

      // Readable form of a class: course, time, teacher, room
      const describe = (v) => {
        if (!v) return null
        const a = assignmentsById[v.course_assignment_id]
        const course = a && courses[a.course_id]
        const teacher = a && teachers[a.teacher_id]
        return {
          course: course ? `${course.short_code} · ${course.name}` : 'Unknown course',
          code: course?.short_code || 'a class',
          time: v.day && v.start_slot ? `${dayLabel(v.day)} S${v.start_slot}${v.end_slot !== v.start_slot ? `–S${v.end_slot}` : ''} (${slotRangeLabel(v.start_slot, v.end_slot)})` : '',
          teacher: teacher ? `${teacher.title_prefix || ''} ${teacher.full_name}`.trim() : '',
          room: rooms[v.room_id]?.room_number || '',
        }
      }

      setPendingChanges(data.map(c => ({
        ...c,
        changed_by_user: users[c.changed_by] || null,
        section_name: sectionsById[c.section_id]?.name || 'Section',
        before: describe(c.old_values),
        after: describe(c.new_values),
        generated: c.change_type === 'auto_generate'
          ? [...(c.new_values?.slots || [])]
              .sort((x, y) => DAYS.indexOf(x.day) - DAYS.indexOf(y.day) || x.start_slot - y.start_slot)
              .map(describe)
          : null,
      })))
    } catch (err) {
      console.error('fetchPendingChanges:', err)
      setPendingChanges([])
    }
  }

  // Approve (the database applies the change) or reject (it is discarded)
  const handleReview = async (approve) => {
    if (!reviewModal) return
    setReviewing(true)
    try {
      const { error } = await supabase.rpc('review_timetable_change', {
        p_change: reviewModal.id,
        p_approve: approve,
        p_note: reviewNote.trim() || null,
      })
      if (error) throw error

      toast.success(approve ? 'Change approved and applied' : 'Change rejected')
      setReviewModal(null)
      setReviewNote('')
      fetchPendingChanges()
      if (selectedSection) fetchTimetable()
    } catch (err) {
      console.error('handleReview:', err)
      toast.error(err.message || 'Failed to review the change')
      fetchPendingChanges()
    } finally {
      setReviewing(false)
    }
  }

  const CHANGE_LABELS = {
    create: { label: 'ADD CLASS', className: 'badge-success' },
    update: { label: 'CHANGE CLASS', className: 'badge-warning' },
    delete: { label: 'REMOVE CLASS', className: 'badge-danger' },
    bulk_delete: { label: 'CLEAR ALL', className: 'badge-danger' },
    auto_generate: { label: 'GENERATED TIMETABLE', className: 'badge-info' },
  }

  // Details of one request, shared by the list and the review dialog
  const renderChangeDetails = (change) => {
    const line = (d) => [d?.time, d?.teacher, d?.room].filter(Boolean).join(' · ')
    if (change.change_type === 'bulk_delete') {
      return <p className="text-sm text-gray-700">Remove all {change.old_values?.slot_count ?? ''} classes from the timetable</p>
    }
    if (change.change_type === 'auto_generate') {
      return (
        <div className="text-sm text-gray-700 space-y-1">
          <p>
            Replace the {change.old_values?.slot_count ?? 0} current classes with a timetable of{' '}
            {change.new_values?.slot_count ?? change.generated?.length ?? 0} classes made by the generator
          </p>
          <ul className="max-h-40 overflow-y-auto text-xs text-gray-600 space-y-0.5 border-l-2 border-gray-200 pl-2">
            {(change.generated || []).map((d, i) => (
              <li key={i}><span className="font-medium text-gray-800">{d?.code}</span> · {line(d)}</li>
            ))}
          </ul>
        </div>
      )
    }
    if (change.change_type === 'update') {
      return (
        <div className="text-sm text-gray-700 space-y-0.5">
          <p className="font-semibold text-gray-900">{change.after?.course || change.before?.course}</p>
          <p><span className="text-gray-500">From:</span> {line(change.before)}</p>
          <p><span className="text-gray-500">To:</span> {line(change.after)}</p>
        </div>
      )
    }
    const d = change.after || change.before
    return (
      <div className="text-sm text-gray-700 space-y-0.5">
        <p className="font-semibold text-gray-900">{d?.course}</p>
        <p>{line(d)}</p>
      </div>
    )
  }

  // Download the section's timetable as an A4 landscape PDF
  const handleExportPdf = async () => {
    const sectionName = sections.find(s => s.id === selectedSection)?.name || 'Section'
    const semester = semesters.find(s => s.id === selectedSemester)
    const semesterName = semester?.name || ''
    const personName = (t) => (t ? `${t.title_prefix || ''} ${t.full_name}`.trim() : '')
    try {
      await exportTimetablePdf({
        title: `Class Timetable: ${sectionName}`,
        details: [
          profile?.department?.name,
          semesterName,
          semester?.start_date ? `${pdfDate(semester.start_date)} to ${pdfDate(semester.end_date)}` : null,
        ],
        status: null,
        slots: timetableSlots,
        colorKey: (s) => s.course_assignment?.course?.short_code,
        cellLines: (s, { compact }) => {
          const a = s.course_assignment
          const code = a?.course?.short_code
          if (compact) return [a?.group ? `${code} (${a.group.name})` : code, s.room?.room_number]
          return [code, a?.group?.name, personName(a?.teacher), s.room?.room_number]
        },
        table: {
          columns: [
            { header: 'Code', weight: 1 }, { header: 'Course', weight: 3 }, { header: 'For', weight: 1.6 },
            { header: 'Teacher', weight: 2.4 }, { header: 'Room(s)', weight: 1.6 }, { header: 'Periods / week', weight: 1.2 },
          ],
          rows: courseTableRows(timetableSlots, s => ({
            key: s.course_assignment_id,
            code: s.course_assignment?.course?.short_code || '',
            name: s.course_assignment?.course?.name || '',
            group: s.course_assignment?.group?.name || 'Whole section',
            teacher: personName(s.course_assignment?.teacher),
            room: s.room?.room_number,
          })).map(r => [r.code, r.name, r.group, r.teacher, [...r.rooms].join(', '), String(r.hours)]),
        },
        signatures: ['Prepared by (Coordinator)', 'Approved by (Head of Department)'],
        fileName: `${sectionName}_${semesterName}_timetable.pdf`,
      })
    } catch (err) {
      console.error('handleExportPdf:', err)
      toast.error('Failed to export the PDF')
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Timetable</h1>
        <p className="text-gray-500 text-sm mt-1">View department schedule and review changes</p>
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 bg-gray-100 p-1 rounded-xl w-fit">
        <button
          onClick={() => setActiveTab('timetable')}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            activeTab === 'timetable' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <Eye className="w-4 h-4 inline mr-1.5" />
          View Timetable
        </button>
        <button
          onClick={() => setActiveTab('changes')}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors relative ${
            activeTab === 'changes' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <Clock className="w-4 h-4 inline mr-1.5" />
          Pending Changes
          {pendingChanges.length > 0 && (
            <span className="ml-1.5 bg-yellow-500 text-white text-xs px-1.5 py-0.5 rounded-full">
              {pendingChanges.length}
            </span>
          )}
        </button>
      </div>

      {/* Timetable Tab */}
      {activeTab === 'timetable' && (
        <div className="space-y-4">
          {/* No semesters yet */}
          {semesters.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-600 font-medium">No semesters found</p>
              <p className="text-sm text-gray-400 mt-1">
                The Coordinator needs to create a semester first
              </p>
            </div>
          ) : (
            <>
              {/* Filters */}
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Section</label>
                    <select
                      value={selectedSection}
                      onChange={(e) => setSelectedSection(e.target.value)}
                      className="input-field"
                      disabled={sections.length === 0}
                    >
                      {sections.length === 0
                        ? <option>No sections yet</option>
                        : sections.map(s => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))
                      }
                    </select>
                  </div>
                </div>
              </div>

              {!loading && timetableSlots.length > 0 && (
                <div className="flex justify-end">
                  <button onClick={handleExportPdf} className="btn-secondary flex items-center text-sm">
                    <Download className="w-4 h-4 mr-1.5" /> Export PDF
                  </button>
                </div>
              )}

              {/* Timetable Grid */}
              {loading ? (
                <div className="flex items-center justify-center h-48">
                  <LoadingSpinner size="lg" />
                </div>
              ) : sections.length === 0 ? (
                <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                  <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-600 font-medium">No sections found</p>
                  <p className="text-sm text-gray-400 mt-1">
                    The Coordinator needs to create sections for this semester
                  </p>
                </div>
              ) : timetableSlots.length === 0 ? (
                <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
                  <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-600 font-medium">No published timetable yet</p>
                  <p className="text-sm text-gray-400 mt-1">
                    The Coordinator needs to create and publish the timetable
                  </p>
                </div>
              ) : (
            <TimetableGrid
              slots={timetableSlots}
              colorFor={(s) => colorMap[s.course_assignment?.course?.short_code] || COURSE_COLORS[0]}
              renderSlot={(s) => {
                const teacher = s.course_assignment?.teacher
                return (
                  <>
                    <p className="font-semibold truncate">{s.course_assignment?.course?.short_code}</p>
                    {s.course_assignment?.group && <p className="truncate text-[10px] font-medium">{s.course_assignment.group.name}</p>}
                    <p className="truncate opacity-80">{teacher?.title_prefix} {teacher?.full_name}</p>
                    <p className="truncate opacity-70">{s.room?.room_number}</p>
                  </>
                )
              }}
            />
              )}
            </>
          )}
        </div>
      )}

      {/* Pending Changes Tab */}
      {activeTab === 'changes' && (
        <div className="space-y-4">
          {pendingChanges.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <CheckCircle className="w-12 h-12 text-green-400 mx-auto mb-3" />
              <p className="text-gray-500">No pending changes to review</p>
            </div>
          ) : (
            pendingChanges.map((change) => (
              <div key={change.id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
                <div className="flex items-start justify-between flex-wrap gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2 mb-2">
                      <span className={`badge text-xs ${CHANGE_LABELS[change.change_type]?.className || 'badge-gray'}`}>
                        {CHANGE_LABELS[change.change_type]?.label || change.change_type.toUpperCase()}
                      </span>
                      <span className="badge badge-gray text-xs">{change.section_name}</span>
                    </div>
                    {renderChangeDetails(change)}
                    <p className="text-xs text-gray-400 mt-2">
                      Requested by {change.changed_by_user ? `${change.changed_by_user.title_prefix || ''} ${change.changed_by_user.full_name}`.trim() : 'the Coordinator'} ·{' '}
                      {new Date(change.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </p>
                  </div>
                  <button
                    onClick={() => { setReviewModal(change); setReviewNote('') }}
                    className="btn-primary text-sm px-3 py-1.5"
                  >
                    Review
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Review Modal */}
      {reviewModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-lg">
            <div className="px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">Review Timetable Change</h3>
            </div>
            <div className="px-5 py-4 space-y-4">
              {/* Change details */}
              <div className="bg-gray-50 rounded-lg p-3 space-y-2">
                <div className="flex items-center flex-wrap gap-2">
                  <span className={`badge text-xs ${CHANGE_LABELS[reviewModal.change_type]?.className || 'badge-gray'}`}>
                    {CHANGE_LABELS[reviewModal.change_type]?.label || reviewModal.change_type}
                  </span>
                  <span className="badge badge-gray text-xs">{reviewModal.section_name}</span>
                </div>
                {renderChangeDetails(reviewModal)}
                <p className="text-xs text-gray-500">
                  Approving applies the change to the draft timetable. It is checked again for clashes first.
                </p>
              </div>

              {/* Note */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Note (optional)
                </label>
                <textarea
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  rows={3}
                  className="input-field resize-none"
                  placeholder="Add a comment for the coordinator..."
                />
              </div>

              {/* Actions */}
              <div className="flex space-x-3 pt-1 pb-2">
                <button
                  onClick={() => { setReviewModal(null); setReviewNote('') }}
                  className="flex-1 btn-secondary"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleReview(false)}
                  disabled={reviewing}
                  className="flex-1 btn-danger flex items-center justify-center disabled:opacity-50"
                >
                  <XCircle className="w-4 h-4 mr-1.5" />
                  Reject
                </button>
                <button
                  onClick={() => handleReview(true)}
                  disabled={reviewing}
                  className="flex-1 btn-success flex items-center justify-center disabled:opacity-50"
                >
                  <CheckCircle className="w-4 h-4 mr-1.5" />
                  Approve
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default TimetablePage
