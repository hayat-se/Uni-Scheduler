import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { Users, Search, ChevronDown, ChevronUp, Calendar } from 'lucide-react'
import { LEVELS, OWED, levelFor, slotHours } from '../../lib/hours'
import LoadingSpinner from '../../components/LoadingSpinner'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
const SLOTS = [1,2,3,4,5,6,7,8,9]

const TeacherProfilesPage = () => {
  const { profile } = useAuth()
  const [teachers, setTeachers] = useState([])
  const [semesters, setSemesters] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [expandedTeacher, setExpandedTeacher] = useState(null)
  const [teacherDetails, setTeacherDetails] = useState({})

  useEffect(() => {
    if (profile?.department_id) {
      fetchTeachers()
      fetchSemesters()
    }
  }, [profile])

  const fetchSemesters = async () => {
    const { data } = await supabase
      .from('semesters')
      .select('id, name')
      .eq('department_id', profile.department_id)
      .order('created_at', { ascending: false })
    setSemesters(data || [])
    if (data?.length > 0) setSelectedSemester(data[0].id)
  }

  const fetchTeachers = async () => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, full_name, title_prefix, email, created_at')
        .eq('department_id', profile.department_id)
        .eq('role', 'teacher')
        .eq('is_active', true)
        .order('full_name')
      if (error) throw error
      setTeachers(data || [])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  // The department's alert levels for the semester
  const [thresholds, setThresholds] = useState(null)
  useEffect(() => {
    if (!selectedSemester || !profile?.department_id) return
    supabase.from('missed_hours_config').select('warning_threshold, alert_threshold, critical_threshold')
      .eq('department_id', profile.department_id).eq('semester_id', selectedSemester).maybeSingle()
      .then(({ data }) => setThresholds(data || null))
  }, [selectedSemester, profile])

  const hoursToMakeUp = async (teacherId) => {
    const { data: assignments } = await supabase.from('course_assignments').select('id')
      .eq('teacher_id', teacherId).eq('semester_id', selectedSemester)
    if (!assignments?.length) return 0
    const { data: slots } = await supabase.from('timetable_slots').select('id, start_slot, end_slot')
      .in('course_assignment_id', assignments.map(a => a.id))
    if (!slots?.length) return 0
    const { data: owed } = await supabase.from('class_attendance').select('timetable_slot_id')
      .in('timetable_slot_id', slots.map(s => s.id)).in('status', OWED)
    const hours = Object.fromEntries(slots.map(s => [s.id, slotHours(s)]))
    return (owed || []).reduce((n, a) => n + (hours[a.timetable_slot_id] || 0), 0)
  }

  const fetchTeacherDetails = async (teacherId) => {
    if (teacherDetails[teacherId]) return // already loaded

    try {
      const [assignmentsRes, availabilityRes, missedHours] = await Promise.all([
        // Course assignments
        supabase
          .from('course_assignments')
          .select('id, course:courses(name, short_code, credit_hours)')
          .eq('teacher_id', teacherId)
          .eq('semester_id', selectedSemester),

        // Availability grid
        supabase
          .from('teacher_availability')
          .select('day, slot_number, is_available, special_case_note')
          .eq('teacher_id', teacherId)
          .eq('semester_id', selectedSemester),

        // Hours to make up: missed and cancelled classes not made up yet
        hoursToMakeUp(teacherId),
      ])

      setTeacherDetails(prev => ({
        ...prev,
        [teacherId]: {
          assignments: assignmentsRes.data || [],
          availability: availabilityRes.data || [],
          missedHours,
        }
      }))
    } catch (err) {
      console.error('Failed to load teacher details:', err)
    }
  }

  const toggleExpand = async (teacherId) => {
    if (expandedTeacher === teacherId) {
      setExpandedTeacher(null)
    } else {
      setExpandedTeacher(teacherId)
      await fetchTeacherDetails(teacherId)
    }
  }

  const STATUS_COLORS = ['text-green-700 bg-green-100', 'text-yellow-700 bg-yellow-100', 'text-orange-700 bg-orange-100', 'text-red-700 bg-red-100']
  const getMissedHoursStatus = (hours) => {
    const level = levelFor(hours, thresholds)
    return { label: LEVELS[level].label, color: STATUS_COLORS[level] }
  }

  const isAvailable = (availability, day, slot) => {
    const entry = availability.find(a => a.day === day && a.slot_number === slot)
    return entry ? entry.is_available : true // default available
  }

  const filtered = teachers.filter(t =>
    t.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    t.email.toLowerCase().includes(searchTerm.toLowerCase())
  )

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Teacher Profiles</h1>
        <p className="text-gray-500 text-sm mt-1">View availability, assignments, and missed hours</p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search teachers..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input-field pl-9 text-sm"
            />
          </div>
          <select
            value={selectedSemester}
            onChange={(e) => { setSelectedSemester(e.target.value); setTeacherDetails({}) }}
            className="input-field text-sm"
          >
            {semesters.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Teacher List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Users className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">No teachers found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(teacher => {
            const details = teacherDetails[teacher.id]
            const isExpanded = expandedTeacher === teacher.id
            const missedStatus = getMissedHoursStatus(details?.missedHours || 0)

            return (
              <div key={teacher.id} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                {/* Teacher row */}
                <button
                  onClick={() => toggleExpand(teacher.id)}
                  className="w-full flex items-center justify-between px-4 sm:px-6 py-4 hover:bg-gray-50 transition-colors text-left"
                >
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 bg-indigo-100 rounded-full flex items-center justify-center flex-shrink-0">
                      <span className="text-indigo-700 font-semibold text-sm">
                        {teacher.full_name.charAt(0)}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">
                        {teacher.title_prefix} {teacher.full_name}
                      </p>
                      <p className="text-xs text-gray-500">{teacher.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3">
                    {details && (
                      <span className={`badge text-xs ${missedStatus.color}`}>
                        {missedStatus.label}
                      </span>
                    )}
                    {isExpanded
                      ? <ChevronUp className="w-4 h-4 text-gray-400" />
                      : <ChevronDown className="w-4 h-4 text-gray-400" />
                    }
                  </div>
                </button>

                {/* Expanded details */}
                {isExpanded && (
                  <div className="border-t border-gray-100 px-4 sm:px-6 py-4 space-y-5 bg-gray-50">
                    {!details ? (
                      <div className="flex justify-center py-4"><LoadingSpinner size="md" /></div>
                    ) : (
                      <>
                        {/* Stats row */}
                        <div className="grid grid-cols-3 gap-3">
                          <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                            <p className="text-2xl font-bold text-gray-900">{details.assignments.length}</p>
                            <p className="text-xs text-gray-500 mt-0.5">Courses</p>
                          </div>
                          <div className="bg-white rounded-lg border border-gray-200 p-3 text-center">
                            <p className="text-2xl font-bold text-gray-900">{details.missedHours}</p>
                            <p className="text-xs text-gray-500 mt-0.5">Hours to make up</p>
                          </div>
                          <div className={`rounded-lg border p-3 text-center ${missedStatus.color}`}>
                            <p className="text-sm font-bold">{missedStatus.label}</p>
                            <p className="text-xs mt-0.5">Status</p>
                          </div>
                        </div>

                        {/* Assigned courses */}
                        {details.assignments.length > 0 && (
                          <div>
                            <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Assigned Courses</p>
                            <div className="flex flex-wrap gap-2">
                              {details.assignments.map(a => (
                                <span key={a.id} className="badge badge-info text-xs">
                                  {a.course?.short_code} ({a.course?.credit_hours} CH)
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Availability grid */}
                        <div>
                          <p className="text-xs font-semibold text-gray-500 uppercase mb-2 flex items-center">
                            <Calendar className="w-3.5 h-3.5 mr-1.5" />
                            Availability Grid
                          </p>
                          <div className="overflow-x-auto">
                            <table className="text-xs border-collapse">
                              <thead>
                                <tr>
                                  <th className="px-2 py-1 text-gray-500 font-medium text-left w-16">Day</th>
                                  {SLOTS.map(s => (
                                    <th key={s} className="px-2 py-1 text-gray-500 font-medium text-center w-8">S{s}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {DAYS.map(day => (
                                  <tr key={day}>
                                    <td className="px-2 py-1 font-medium text-gray-700 capitalize">{day.slice(0,3)}</td>
                                    {SLOTS.map(slot => {
                                      const avail = isAvailable(details.availability, day, slot)
                                      return (
                                        <td key={slot} className="px-1 py-1 text-center">
                                          <div className={`w-6 h-6 rounded mx-auto ${
                                            avail ? 'bg-green-100' : 'bg-red-100'
                                          }`} title={avail ? 'Available' : 'Unavailable'} />
                                        </td>
                                      )
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                              <span className="flex items-center"><div className="w-3 h-3 bg-green-100 rounded mr-1" />Available</span>
                              <span className="flex items-center"><div className="w-3 h-3 bg-red-100 rounded mr-1" />Unavailable</span>
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default TeacherProfilesPage
