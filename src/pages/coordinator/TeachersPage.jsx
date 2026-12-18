import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { Users, Search, ChevronDown, ChevronUp, Mail, Calendar } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'
import AvailabilityRequestPanel from '../../components/AvailabilityRequestPanel'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
const SLOTS = [1,2,3,4,5,6,7,8,9]

const TeachersPage = () => {
  const { profile } = useAuth()
  const [teachers, setTeachers] = useState([])
  const [semesters, setSemesters] = useState([])
  const [selectedSemester, setSelectedSemester] = useState('')
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [expandedId, setExpandedId] = useState(null)
  const [details, setDetails] = useState({})

  useEffect(() => { if (profile?.department_id) { fetchTeachers(); fetchSemesters() } }, [profile])

  const fetchSemesters = async () => {
    const { data } = await supabase.from('semesters').select('id, name')
      .eq('department_id', profile.department_id).order('created_at', { ascending: false })
    setSemesters(data || [])
    if (data?.length > 0) setSelectedSemester(data[0].id)
  }

  const fetchTeachers = async () => {
    try {
      const { data, error } = await supabase.from('users')
        .select('id, full_name, title_prefix, email, created_at')
        .eq('department_id', profile.department_id)
        .eq('role', 'teacher').eq('is_active', true).order('full_name')
      if (error) throw error
      setTeachers(data || [])
    } catch { toast.error('Failed to load teachers') }
    finally { setLoading(false) }
  }

  const fetchDetails = async (teacherId) => {
    if (details[teacherId]) return
    try {
      const [availRes, assignRes] = await Promise.all([
        supabase.from('teacher_availability').select('day, slot_number, is_available')
          .eq('teacher_id', teacherId).eq('semester_id', selectedSemester),
        supabase.from('course_assignments').select('id, course_id')
          .eq('teacher_id', teacherId).eq('semester_id', selectedSemester),
      ])

      let coursesMap = {}
      if (assignRes.data?.length > 0) {
        const courseIds = assignRes.data.map(a => a.course_id)
        const { data: courses } = await supabase.from('courses')
          .select('id, name, short_code').in('id', courseIds)
        ;(courses || []).forEach(c => { coursesMap[c.id] = c })
      }

      setDetails(prev => ({
        ...prev,
        [teacherId]: {
          availability: availRes.data || [],
          assignments: (assignRes.data || []).map(a => ({ ...a, course: coursesMap[a.course_id] })),
        }
      }))
    } catch (err) { console.error(err) }
  }

  const toggleExpand = async (id) => {
    if (expandedId === id) { setExpandedId(null); return }
    setExpandedId(id)
    await fetchDetails(id)
  }

  const isAvailable = (availability, day, slot) => {
    const entry = availability.find(a => a.day === day && a.slot_number === slot)
    return entry ? entry.is_available : true
  }

  const filtered = teachers.filter(t =>
    t.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    t.email.toLowerCase().includes(searchTerm.toLowerCase())
  )

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Teachers</h1>
        <p className="text-gray-500 text-sm mt-1">View teacher availability and course assignments</p>
      </div>

      <AvailabilityRequestPanel profile={profile} semesterId={selectedSemester} />

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input type="text" placeholder="Search teachers..." value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)} className="input-field pl-9 text-sm" />
          </div>
          <select value={selectedSemester}
            onChange={(e) => { setSelectedSemester(e.target.value); setDetails({}) }}
            className="input-field text-sm">
            {semesters.length === 0
              ? <option>No semesters</option>
              : semesters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Users className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">No active teachers</p>
          <p className="text-sm text-gray-400 mt-1">Approve teacher registrations from the Approvals page</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(teacher => {
            const d = details[teacher.id]
            const isExpanded = expandedId === teacher.id
            return (
              <div key={teacher.id} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <button onClick={() => toggleExpand(teacher.id)}
                  className="w-full flex items-center justify-between px-4 sm:px-6 py-4 hover:bg-gray-50 transition-colors text-left">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                      <span className="text-blue-700 font-semibold text-sm">{teacher.full_name.charAt(0)}</span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{teacher.title_prefix} {teacher.full_name}</p>
                      <div className="flex items-center text-xs text-gray-500 mt-0.5 space-x-1">
                        <Mail className="w-3 h-3" /><span>{teacher.email}</span>
                      </div>
                    </div>
                  </div>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                </button>

                {isExpanded && (
                  <div className="border-t border-gray-100 px-4 sm:px-6 py-4 bg-gray-50 space-y-4">
                    {!d ? (
                      <div className="flex justify-center py-4"><LoadingSpinner size="md" /></div>
                    ) : (
                      <>
                        {/* Assignments */}
                        <div>
                          <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Assigned Courses</p>
                          {d.assignments.length === 0 ? (
                            <p className="text-xs text-gray-400">No courses assigned this semester</p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {d.assignments.map(a => (
                                <span key={a.id} className="badge badge-info text-xs">
                                  {a.course?.short_code || 'Unknown'}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Availability */}
                        <div>
                          <p className="text-xs font-semibold text-gray-500 uppercase mb-2 flex items-center">
                            <Calendar className="w-3.5 h-3.5 mr-1.5" />Availability Grid
                          </p>
                          <div className="overflow-x-auto">
                            <table className="text-xs border-collapse">
                              <thead>
                                <tr>
                                  <th className="px-2 py-1 text-gray-500 font-medium text-left w-12">Day</th>
                                  {SLOTS.map(s => (
                                    <th key={s} className="px-1.5 py-1 text-gray-500 font-medium text-center w-7">S{s}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {DAYS.map(day => (
                                  <tr key={day}>
                                    <td className="px-2 py-1 font-medium text-gray-700 capitalize">{day.slice(0,3)}</td>
                                    {SLOTS.map(slot => (
                                      <td key={slot} className="px-1 py-1 text-center">
                                        <div className={`w-5 h-5 rounded mx-auto ${
                                          isAvailable(d.availability, day, slot) ? 'bg-green-200' : 'bg-red-200'
                                        }`} />
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                              <span className="flex items-center"><div className="w-3 h-3 bg-green-200 rounded mr-1" />Available</span>
                              <span className="flex items-center"><div className="w-3 h-3 bg-red-200 rounded mr-1" />Unavailable</span>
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

export default TeachersPage
