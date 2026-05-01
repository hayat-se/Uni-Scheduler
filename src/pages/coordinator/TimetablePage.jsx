import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { CalendarDays } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
const SLOTS = [
  { n: 1, label: '8:30–9:25' },
  { n: 2, label: '9:30–10:25' },
  { n: 3, label: '10:30–11:25' },
  { n: 4, label: '11:30–12:25' },
  { n: 5, label: '12:30–1:25' },
  { n: 6, label: '1:30–2:25' },
  { n: 7, label: '2:30–3:25' },
  { n: 8, label: '3:30–4:25' },
  { n: 9, label: '4:30–5:25' },
]

const COURSE_COLORS = [
  'bg-blue-100 text-blue-800 border-blue-200',
  'bg-purple-100 text-purple-800 border-purple-200',
  'bg-green-100 text-green-800 border-green-200',
  'bg-orange-100 text-orange-800 border-orange-200',
  'bg-pink-100 text-pink-800 border-pink-200',
  'bg-teal-100 text-teal-800 border-teal-200',
  'bg-yellow-100 text-yellow-800 border-yellow-200',
  'bg-red-100 text-red-800 border-red-200',
]

const TimetablePage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [sections, setSections] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [selectedSection, setSelectedSection] = useState('')
  const [timetableSlots, setTimetableSlots] = useState([])
  const [colorMap, setColorMap] = useState({})
  const [loading, setLoading] = useState(false)

  // Fetch semesters on component mount
  useEffect(() => {
    if (profile?.department_id) {
      fetchSemesters()
    }
  }, [profile])

  // Fetch sections when semester changes
  useEffect(() => {
    if (selectedSemester) {
      fetchSections()
    }
  }, [selectedSemester])

  // Fetch timetable when section changes
  useEffect(() => {
    if (selectedSection) {
      fetchTimetable()
    }
  }, [selectedSection])

  const fetchSemesters = async () => {
    try {
      const { data, error } = await supabase
        .from('semesters')
        .select('id, name')
        .eq('department_id', profile.department_id)
        .order('created_at', { ascending: false })

      if (error) throw error

      setSemesters(data || [])
      // Default to most recent semester
      if (data?.length > 0) {
        setSelectedSemester(data[0].id)
      }
    } catch (err) {
      console.error('fetchSemesters:', err)
      toast.error('Failed to load semesters')
    }
  }

  const fetchSections = async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('sections')
        .select('id, name')
        .eq('semester_id', selectedSemester)
        .order('name')

      if (error) throw error

      setSections(data || [])
      // Default to first section
      if (data?.length > 0) {
        setSelectedSection(data[0].id)
      } else {
        setSelectedSection('')
      }
    } catch (err) {
      console.error('fetchSections:', err)
      toast.error('Failed to load sections')
    } finally {
      setLoading(false)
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
      // Fetch timetable slots for selected section (show all slots, not just published)
      const { data, error } = await supabase
        .from('timetable_slots')
        .select('id, day, start_slot, end_slot, slot_type, is_published, room_id, course_assignment_id')
        .eq('section_id', selectedSection)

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

      // Enrich slots with nested objects
      const enriched = data.map(s => ({
        ...s,
        room: roomsMap[s.room_id] || null,
        course_assignment: assignmentsMap[s.course_assignment_id] || null,
      }))

      // Build color map for consistent course colors
      const uniqueCodes = [...new Set(enriched.map(s => s.course_assignment?.course?.short_code).filter(Boolean))]
      const map = {}
      uniqueCodes.forEach((c, i) => { map[c] = COURSE_COLORS[i % COURSE_COLORS.length] })
      setColorMap(map)
      setTimetableSlots(enriched)
    } catch (err) {
      console.error('fetchTimetable:', err)
      toast.error('Failed to load timetable')
      setTimetableSlots([])
    } finally {
      setLoading(false)
    }
  }

  // Helper function to check if a slot is Friday Jumma Break
  const isFriday12to2 = (day, slotNum) =>
    day === 'friday' && (slotNum === 5 || slotNum === 6)

  // Helper to find slot data for a given day and slot number
  const getSlotForCell = (day, slotNum) => {
    return timetableSlots.find(s =>
      s.day === day &&
      slotNum >= s.start_slot &&
      slotNum <= s.end_slot
    )
  }

  // Helper to check if this is the starting slot (for colSpan rendering)
  const isSlotStart = (slot, slotNum) => slot?.start_slot === slotNum

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Timetable</h1>
        <p className="text-gray-500 text-sm mt-1">Create and manage section timetables</p>
      </div>

      {/* No semesters state */}
      {semesters.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-600 font-medium">No semesters found</p>
          <p className="text-sm text-gray-400 mt-1">
            Create a semester first to start building timetables
          </p>
        </div>
      ) : (
        <>
          {/* Semester and Section Selection */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Semester
                </label>
                <select
                  value={selectedSemester}
                  onChange={(e) => setSelectedSemester(e.target.value)}
                  className="input-field"
                >
                  {semesters.map((sem) => (
                    <option key={sem.id} value={sem.id}>
                      {sem.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Section
                </label>
                <select
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  className="input-field"
                  disabled={sections.length === 0}
                >
                  {sections.length === 0 ? (
                    <option>No sections yet</option>
                  ) : (
                    sections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Loading state */}
          {loading ? (
            <div className="flex items-center justify-center h-48">
              <LoadingSpinner size="lg" />
            </div>
          ) : sections.length === 0 ? (
            /* No sections state */
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <CalendarDays className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-600 font-medium">No sections found</p>
              <p className="text-sm text-gray-400 mt-1">
                Create sections for this semester to start building timetables
              </p>
            </div>
          ) : (
            /* Timetable Grid */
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
                          // Handle Friday Jumma Break (slots 5-6)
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

                          // Check if there's a slot for this cell
                          const slotData = getSlotForCell(day, slot.n)
                          
                          // Empty cell - no slot scheduled
                          if (!slotData) {
                            return (
                              <td key={slot.n} className="px-2 py-2 border-r border-gray-200 min-h-[60px]">
                              </td>
                            )
                          }

                          // If this is not the start of the slot, skip (colSpan handles it)
                          if (!isSlotStart(slotData, slot.n)) return null

                          // Calculate colSpan for multi-slot courses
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
  )
}

export default TimetablePage
