import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, CalendarDays, Clock, CalendarCheck, ChevronRight, AlertTriangle, CalendarClock } from 'lucide-react'
import { LEVELS } from '../../lib/hours'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchSemesters, fetchTeacherSchedule } from '../../lib/teacherData'
import { DAYS, dayLabel, slotRangeLabel } from '../../lib/timetable'
import LoadingSpinner from '../../components/LoadingSpinner'

// Today as 'monday'…'friday', or null at the weekend
const todayKey = () => DAYS[new Date().getDay() - 1] || null

const TeacherDashboard = () => {
  const { profile } = useAuth()
  const [semester, setSemester] = useState(null)
  const [schedule, setSchedule] = useState({ assignments: [], slots: [] })
  const [hasAvailability, setHasAvailability] = useState(true)
  const [loading, setLoading] = useState(true)
  // Missed-hours level and makeup proposals waiting for an answer
  const [hoursAlert, setHoursAlert] = useState(null)
  const [proposals, setProposals] = useState(0)

  useEffect(() => {
    if (!profile?.department_id) return
    const load = async () => {
      try {
        const semesters = await fetchSemesters(profile.department_id)
        const current = semesters[0] || null
        setSemester(current)
        if (current) {
          const [sched, avail] = await Promise.all([
            fetchTeacherSchedule(profile.id, current.id),
            supabase.from('teacher_availability').select('id', { count: 'exact', head: true })
              .eq('teacher_id', profile.id).eq('semester_id', current.id),
          ])
          setSchedule(sched)
          setHasAvailability((avail.count || 0) > 0)
          const slotIds = sched.slots.map(s => s.id)
          const [alertRes, proposalRes] = await Promise.all([
            supabase.from('missed_hours_alerts').select('level, outstanding_hours')
              .eq('teacher_id', profile.id).eq('semester_id', current.id).maybeSingle(),
            slotIds.length
              ? supabase.from('makeup_classes').select('id', { count: 'exact', head: true })
                  .in('original_slot_id', slotIds).eq('teacher_response', 'pending')
                  .gt('recommendation_expires_at', new Date().toISOString())
              : Promise.resolve({ count: 0 }),
          ])
          setHoursAlert(alertRes.data?.level > 0 ? alertRes.data : null)
          setProposals(proposalRes.count || 0)
        }
      } catch {
        toast.error('Failed to load your dashboard')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [profile])

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  const { assignments, slots } = schedule
  const weeklyHours = slots.reduce((sum, s) => sum + (s.end_slot - s.start_slot + 1), 0)
  const today = todayKey()
  // Next teaching day from today onward (wrapping to Monday), for the "upcoming" list
  const order = today ? [...DAYS.slice(DAYS.indexOf(today)), ...DAYS.slice(0, DAYS.indexOf(today))] : DAYS
  const nextDay = order.find(d => slots.some(s => s.day === d)) || null
  const dayClasses = slots.filter(s => s.day === nextDay).sort((a, b) => a.start_slot - b.start_slot)

  const cards = [
    { label: 'Courses this semester', value: assignments.length, icon: BookOpen, color: 'text-blue-600 bg-blue-50' },
    { label: 'Classes per week', value: slots.length, icon: CalendarDays, color: 'text-purple-600 bg-purple-50' },
    { label: 'Teaching hours per week', value: weeklyHours, icon: Clock, color: 'text-emerald-600 bg-emerald-50' },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Welcome back 👋</h1>
        <p className="text-gray-500 text-sm mt-1">
          {profile?.title_prefix} {profile?.full_name} · Teacher Portal
          {semester ? ` · ${semester.name}` : ''}
        </p>
      </div>

      {semester && !hasAvailability && (
        <Link to="/teacher/availability"
          className="flex items-center justify-between bg-yellow-50 border border-yellow-200 text-yellow-800 rounded-xl px-4 py-3 text-sm hover:bg-yellow-100">
          <span className="flex items-center">
            <CalendarCheck className="w-4 h-4 mr-2 flex-shrink-0" />
            You have not marked any unavailable slots for {semester.name}. Let the Coordinator know when you cannot teach.
          </span>
          <ChevronRight className="w-4 h-4 flex-shrink-0" />
        </Link>
      )}

      {proposals > 0 && (
        <Link to="/teacher/makeup"
          className="flex items-center justify-between bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-3 text-sm hover:bg-blue-100">
          <span className="flex items-center">
            <CalendarClock className="w-4 h-4 mr-2 flex-shrink-0" />
            The Coordinator proposed {proposals === 1 ? 'a makeup time' : `${proposals} makeup times`}. Accept or decline before it expires.
          </span>
          <ChevronRight className="w-4 h-4 flex-shrink-0" />
        </Link>
      )}

      {hoursAlert && (
        <Link to="/teacher/makeup"
          className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm border ${hoursAlert.level >= 3 ? 'bg-red-50 border-red-200 text-red-800' : hoursAlert.level === 2 ? 'bg-orange-50 border-orange-200 text-orange-800' : 'bg-yellow-50 border-yellow-200 text-yellow-800'}`}>
          <span className="flex items-center">
            <AlertTriangle className="w-4 h-4 mr-2 flex-shrink-0" />
            {LEVELS[hoursAlert.level].label}: you have {hoursAlert.outstanding_hours} hour{hoursAlert.outstanding_hours === 1 ? '' : 's'} of classes to make up.
          </span>
          <ChevronRight className="w-4 h-4 flex-shrink-0" />
        </Link>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {cards.map(c => (
          <div key={c.label} className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-500">{c.label}</p>
              <div className={`p-2 rounded-lg ${c.color}`}><c.icon className="w-5 h-5" /></div>
            </div>
            <p className="text-3xl font-bold text-gray-900 mt-2">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">
            {nextDay ? (nextDay === today ? 'Today’s classes' : `Next classes: ${dayLabel(nextDay)}`) : 'Upcoming classes'}
          </h2>
          <Link to="/teacher/timetable" className="text-sm text-primary-600 hover:text-primary-700">Full timetable</Link>
        </div>
        {dayClasses.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-gray-500">
            {assignments.length === 0
              ? 'No courses have been assigned to you this semester yet.'
              : 'Your timetable has not been published yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {dayClasses.map(s => (
              <li key={s.id} className="px-5 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-900">{s.course?.short_code} · {s.course?.name}</p>
                  <p className="text-xs text-gray-500">{s.section?.name} · {s.room?.room_number}</p>
                </div>
                <span className="text-sm text-gray-700 whitespace-nowrap">{slotRangeLabel(s.start_slot, s.end_slot)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

export default TeacherDashboard
