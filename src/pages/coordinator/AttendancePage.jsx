import { useEffect, useState } from 'react'
import { ClipboardCheck, CheckCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { loadSemesters, currentSemester } from '../../lib/semesters'
import { formatDate, todayIso, weekdayOf } from '../../lib/dates'
import { slotRangeLabel } from '../../lib/timetable'
import { loadSemesterClasses, personName } from '../../lib/classData'
import LoadingSpinner from '../../components/LoadingSpinner'

const STATUSES = [
  { value: 'conducted', label: 'Conducted', active: 'bg-green-600 text-white' },
  { value: 'missed', label: 'Missed', active: 'bg-red-600 text-white' },
  { value: 'cancelled', label: 'Cancelled', active: 'bg-gray-600 text-white' },
]

// Mark whether each published class was held on a date. Missed and cancelled
// classes count as hours to make up until a makeup class is held.
const AttendancePage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [semester, setSemester] = useState(null)
  const [classes, setClasses] = useState([])
  const [date, setDate] = useState(todayIso())
  const [marks, setMarks] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(null)
  const today = todayIso()

  useEffect(() => {
    if (!profile?.department_id) return
    loadSemesters(profile.department_id).then(list => {
      setSemesters(list)
      const s = currentSemester(list)
      setSemester(s)
      if (s && (today < s.start_date || today > s.end_date)) setDate(today > s.end_date ? s.end_date : s.start_date)
      if (!s) setLoading(false)
    }).catch(() => { toast.error('Failed to load semesters'); setLoading(false) })
  }, [profile])

  useEffect(() => {
    if (!semester) return
    setLoading(true)
    loadSemesterClasses(semester.id).then(setClasses)
      .catch(() => toast.error('Failed to load classes'))
      .finally(() => setLoading(false))
  }, [semester])

  useEffect(() => { if (semester && date) loadMarks() }, [semester, date])

  const loadMarks = async () => {
    const { data, error } = await supabase.from('class_attendance').select('timetable_slot_id, status').eq('date', date)
    if (error) { toast.error('Failed to load attendance'); return }
    setMarks(Object.fromEntries((data || []).map(r => [r.timetable_slot_id, r.status])))
  }

  const day = weekdayOf(date)
  const dayClasses = classes.filter(c => c.day === day)
    .sort((a, b) => a.start_slot - b.start_slot || (a.section?.name || '').localeCompare(b.section?.name || ''))
  const unmarked = dayClasses.filter(c => !marks[c.id])

  const mark = async (rows) => {
    setSaving(rows.length === 1 ? rows[0].timetable_slot_id : 'all')
    try {
      const { error } = await supabase.from('class_attendance')
        .upsert(rows.map(r => ({ ...r, date })), { onConflict: 'timetable_slot_id,date' })
      if (error) throw error
      setMarks(m => ({ ...m, ...Object.fromEntries(rows.map(r => [r.timetable_slot_id, r.status])) }))
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(null)
    }
  }

  if (loading && !semester) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Attendance</h1>
        <p className="text-gray-500 text-sm mt-1">Record whether each class was held</p>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div>
          <label htmlFor="att-semester" className="block text-sm font-medium text-gray-700 mb-1.5">Semester</label>
          <select id="att-semester" className="input-field" value={semester?.id || ''}
            onChange={(e) => setSemester(semesters.find(s => s.id === e.target.value))}>
            {semesters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="att-date" className="block text-sm font-medium text-gray-700 mb-1.5">Date</label>
          <input id="att-date" type="date" className="input-field" value={date} max={today < (semester?.end_date || today) ? today : semester?.end_date}
            min={semester?.start_date} onChange={(e) => setDate(e.target.value)} />
        </div>
        {unmarked.length > 0 && date <= today && (
          <button onClick={() => mark(unmarked.map(c => ({ timetable_slot_id: c.id, status: 'conducted' })))} disabled={saving === 'all'}
            className="btn-primary flex items-center justify-center text-sm">
            <CheckCheck className="w-4 h-4 mr-1.5" /> Mark the other {unmarked.length} as conducted
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-48"><LoadingSpinner size="lg" /></div>
      ) : !day ? (
        <p className="text-sm text-gray-500">{formatDate(date)} is a weekend day: there are no classes.</p>
      ) : dayClasses.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <ClipboardCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">No published classes on {formatDate(date)}</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <ul className="divide-y divide-gray-100">
            {dayClasses.map(c => {
              const status = marks[c.id]
              return (
                <li key={c.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[14rem]">
                    <p className="text-sm font-medium text-gray-900">
                      {slotRangeLabel(c.start_slot, c.end_slot)} · {c.course?.short_code} · {c.section?.name}{c.group ? ` (${c.group.name})` : ''}
                    </p>
                    <p className="text-xs text-gray-500">{personName(c.teacher)} · {c.room?.room_number}</p>
                  </div>
                  {status === 'makeup' ? (
                    <span className="badge badge-success">Made up</span>
                  ) : (
                    <div className="flex rounded-lg border border-gray-200 overflow-hidden" role="group" aria-label={`Attendance for ${c.course?.short_code} ${c.section?.name}`}>
                      {STATUSES.map(s => (
                        <button key={s.value} disabled={saving === c.id || date > today} aria-pressed={status === s.value}
                          onClick={() => mark([{ timetable_slot_id: c.id, status: s.value }])}
                          className={`px-3 py-1.5 text-xs font-medium min-h-[36px] ${status === s.value ? s.active : 'bg-white text-gray-700 hover:bg-gray-50'} disabled:opacity-50`}>
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

export default AttendancePage
