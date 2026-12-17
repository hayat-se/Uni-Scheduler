import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { CheckCircle, XCircle, Clock, Eye, CalendarDays, Download } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'
import { DAYS, SLOTS, COURSE_COLORS } from '../../lib/timetable'
import { exportTimetablePdf } from '../../lib/pdfExport'

const TimetablePage = () => {
  const { profile } = useAuth()
  const [searchParams] = useSearchParams()
  const [semesters, setSemesters] = useState([])
  const [sections, setSections] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [selectedSection, setSelectedSection] = useState('')
  const [timetableSlots, setTimetableSlots] = useState([])
  const [pendingChanges, setPendingChanges] = useState([])
  const [activeTab, setActiveTab] = useState('timetable') // 'timetable' | 'changes'
  const [loading, setLoading] = useState(false)
  const [reviewModal, setReviewModal] = useState(null) // change being reviewed
  const [reviewNote, setReviewNote] = useState('')
  const [colorMap, setColorMap] = useState({})

  useEffect(() => {
    if (profile?.department_id) {
      fetchSemesters()
      fetchPendingChanges()
    }
  }, [profile])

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
        .select('id, name')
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
        .select('id, day, start_slot, end_slot, slot_type, is_published, room_id, course_assignment_id')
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
          .select('id, teacher_id, course_id')
          .in('id', assignmentIds)

        // Fetch teachers and courses
        const teacherIds = [...new Set((assignments || []).map(a => a.teacher_id).filter(Boolean))]
        const courseIds  = [...new Set((assignments || []).map(a => a.course_id).filter(Boolean))]

        let teachersMap = {}
        let coursesMap  = {}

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

        ;(assignments || []).forEach(a => {
          assignmentsMap[a.id] = {
            ...a,
            teacher: teachersMap[a.teacher_id] || null,
            course:  coursesMap[a.course_id]   || null,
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

  const fetchPendingChanges = async () => {
    try {
      const { data, error } = await supabase
        .from('timetable_changes')
        .select('id, change_type, status, old_values, new_values, created_at, changed_by, timetable_slot_id')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })

      if (error || !data || data.length === 0) {
        setPendingChanges([])
        return
      }

      // Fetch changed_by users
      const userIds = [...new Set(data.map(c => c.changed_by).filter(Boolean))]
      let usersMap = {}
      if (userIds.length > 0) {
        const { data: users } = await supabase
          .from('users')
          .select('id, full_name, title_prefix')
          .in('id', userIds)
        ;(users || []).forEach(u => { usersMap[u.id] = u })
      }

      // Fetch timetable slots
      const slotIds = [...new Set(data.map(c => c.timetable_slot_id).filter(Boolean))]
      let slotsMap = {}
      if (slotIds.length > 0) {
        const { data: slots } = await supabase
          .from('timetable_slots')
          .select('id, day, start_slot, end_slot, course_assignment_id')
          .in('id', slotIds)
        ;(slots || []).forEach(s => { slotsMap[s.id] = s })
      }

      const enriched = data.map(c => ({
        ...c,
        changed_by_user: usersMap[c.changed_by] || null,
        timetable_slot: slotsMap[c.timetable_slot_id] || null,
      }))

      setPendingChanges(enriched)
    } catch (err) {
      console.error('fetchPendingChanges:', err)
      setPendingChanges([])
    }
  }

  const handleReview = async (action) => {
    if (!reviewModal) return
    try {
      const { error } = await supabase
        .from('timetable_changes')
        .update({
          status: action,
          reviewed_by: profile.id,
          review_note: reviewNote,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', reviewModal.id)

      if (error) throw error

      toast.success(`Change ${action} successfully!`)
      setReviewModal(null)
      setReviewNote('')
      fetchPendingChanges()
    } catch (err) {
      toast.error('Failed to update change status')
    }
  }

  // Download the section's timetable as an A4 landscape PDF
  const handleExportPdf = async () => {
    const sectionName = sections.find(s => s.id === selectedSection)?.name || 'Section'
    const semesterName = semesters.find(s => s.id === selectedSemester)?.name || ''
    try {
      await exportTimetablePdf({
        title: `${sectionName} Timetable`,
        subtitle: [profile?.department?.name, semesterName],
        slots: timetableSlots,
        colorKey: (s) => s.course_assignment?.course?.short_code,
        cellLines: (s) => {
          const t = s.course_assignment?.teacher
          return [s.course_assignment?.course?.short_code, t ? `${t.title_prefix || ''} ${t.full_name}`.trim() : '', s.room?.room_number]
        },
        fileName: `${sectionName}_${semesterName}_timetable.pdf`,
      })
    } catch (err) {
      console.error('handleExportPdf:', err)
      toast.error('Failed to export the PDF')
    }
  }

  // Build grid cell lookup: day -> slot -> slot data
  const getSlotForCell = (day, slotNum) => {
    return timetableSlots.find(s =>
      s.day === day &&
      slotNum >= s.start_slot &&
      slotNum <= s.end_slot
    )
  }

  const isSlotStart = (slot, slotNum) => slot?.start_slot === slotNum

  const isFriday12to2 = (day, slotNum) =>
    day === 'friday' && (slotNum === 5 || slotNum === 6)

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
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full border-collapse">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 uppercase border-b border-r border-gray-200 w-24">
                        Day
                      </th>
                      {SLOTS.map(slot => (
                        <th key={slot.n} className="px-2 py-3 text-center text-xs font-semibold text-gray-500 border-b border-r border-gray-200 min-w-[90px]">
                          <div>S{slot.n}</div>
                          <div className="font-normal text-gray-400">{slot.label}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map(day => (
                      <tr key={day} className="border-b border-gray-100">
                        <td className="px-3 py-2 text-xs font-semibold text-gray-700 capitalize border-r border-gray-200 bg-gray-50">
                          {day.slice(0, 3).toUpperCase()}
                        </td>
                        {SLOTS.map(slot => {
                          // Skip Friday slots 5-6 (Jumma break)
                          if (isFriday12to2(day, slot.n)) {
                            if (slot.n === 5) {
                              return (
                                <td key={slot.n} colSpan={2} className="px-2 py-2 text-center border-r border-gray-200 bg-green-50">
                                  <span className="text-xs text-green-700 font-medium">Jumma Break</span>
                                </td>
                              )
                            }
                            return null
                          }

                          const slotData = getSlotForCell(day, slot.n)
                          if (!slotData) {
                            return (
                              <td key={slot.n} className="px-2 py-2 border-r border-gray-200 min-h-[60px]">
                              </td>
                            )
                          }

                          if (!isSlotStart(slotData, slot.n)) return null

                          const span = slotData.end_slot - slotData.start_slot + 1
                          const course = slotData.course_assignment?.course
                          const teacher = slotData.course_assignment?.teacher
                          const colorClass = colorMap[course?.short_code] || COURSE_COLORS[0]

                          return (
                            <td key={slot.n} colSpan={span} className="px-1 py-1 border-r border-gray-200">
                              <div className={`rounded-lg border p-1.5 text-xs ${colorClass}`}>
                                <p className="font-semibold truncate">{course?.short_code}</p>
                                <p className="truncate opacity-80">{teacher?.title_prefix} {teacher?.full_name}</p>
                                <p className="truncate opacity-70">{slotData.room?.room_number}</p>
                              </div>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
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
                  <div>
                    <div className="flex items-center space-x-2 mb-1">
                      <span className={`badge text-xs ${
                        change.change_type === 'create' ? 'badge-success' :
                        change.change_type === 'delete' ? 'badge-danger' : 'badge-warning'
                      }`}>
                        {change.change_type.toUpperCase()}
                      </span>
                      <span className="badge badge-gray text-xs">PENDING</span>
                    </div>
                    <p className="text-sm font-semibold text-gray-900">
                      {change.timetable_slot?.course_assignment?.course?.name || 'Timetable slot'}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {change.timetable_slot?.day?.toUpperCase()} · Slot {change.timetable_slot?.start_slot}–{change.timetable_slot?.end_slot}
                    </p>
                    <p className="text-xs text-gray-500">
                      Teacher: {change.timetable_slot?.course_assignment?.teacher?.title_prefix}{' '}
                      {change.timetable_slot?.course_assignment?.teacher?.full_name}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      Changed by: {change.changed_by_user?.full_name} ·{' '}
                      {new Date(change.created_at).toLocaleDateString()}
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
              <div className="bg-gray-50 rounded-lg p-3 text-sm space-y-1">
                <p><span className="font-medium">Type:</span> {reviewModal.change_type}</p>
                <p><span className="font-medium">Course:</span> {reviewModal.timetable_slot?.course_assignment?.course?.name}</p>
                <p><span className="font-medium">Day:</span> {reviewModal.timetable_slot?.day}</p>
                <p><span className="font-medium">Slots:</span> {reviewModal.timetable_slot?.start_slot} – {reviewModal.timetable_slot?.end_slot}</p>
                <p><span className="font-medium">By:</span> {reviewModal.changed_by_user?.full_name}</p>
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
                  onClick={() => handleReview('rejected')}
                  className="flex-1 btn-danger flex items-center justify-center"
                >
                  <XCircle className="w-4 h-4 mr-1.5" />
                  Reject
                </button>
                <button
                  onClick={() => handleReview('approved')}
                  className="flex-1 btn-success flex items-center justify-center"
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
