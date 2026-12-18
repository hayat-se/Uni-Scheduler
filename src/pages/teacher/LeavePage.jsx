import { useEffect, useState } from 'react'
import { CalendarX2, Send, Undo2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchTeacherSchedule } from '../../lib/teacherData'
import { loadSemesters, currentSemester } from '../../lib/semesters'
import { addDays, formatDate, todayIso, weekdayOf } from '../../lib/dates'
import { classLabel, classTime } from '../../lib/classData'
import LoadingSpinner from '../../components/LoadingSpinner'

const STATUS = {
  pending: 'badge-warning',
  approved: 'badge-success',
  rejected: 'badge-danger',
}

// Planned leave is asked for from tomorrow on; emergency leave covers today,
// tomorrow or a class in the past week (same rules as submit_leave_request)
const dateWindow = (type, semester, today) => {
  const max = type === 'planned' ? semester.end_date : addDays(today, 1)
  const min = type === 'planned' ? addDays(today, 1) : addDays(today, -7)
  return {
    min: min > semester.start_date ? min : semester.start_date,
    max: max < semester.end_date ? max : semester.end_date,
  }
}

const LeavePage = () => {
  const { profile } = useAuth()
  const [semester, setSemester] = useState(null)
  const [slots, setSlots] = useState([])
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ type: 'planned', date: '', slotIds: [], reason: '' })
  const [saving, setSaving] = useState(false)
  const today = todayIso()

  useEffect(() => {
    if (!profile?.department_id) return
    loadSemesters(profile.department_id)
      .then(list => setSemester(currentSemester(list)))
      .catch(() => toast.error('Failed to load the semester'))
      .finally(() => setLoading(false))
  }, [profile])

  useEffect(() => { if (semester) load() }, [semester])

  const load = async () => {
    try {
      const [schedule, requestsRes] = await Promise.all([
        fetchTeacherSchedule(profile.id, semester.id),
        supabase.from('leave_requests')
          .select('id, timetable_slot_id, date, leave_type, reason, status, coordinator_note, submitted_at')
          .eq('teacher_id', profile.id)
          .gte('date', semester.start_date)
          .order('date', { ascending: false }),
      ])
      if (requestsRes.error) throw requestsRes.error
      setSlots(schedule.slots)
      setRequests(requestsRes.data || [])
    } catch (err) {
      console.error('leave load:', err)
      toast.error('Failed to load your leave requests')
    }
  }

  const range = semester ? dateWindow(form.type, semester, today) : null
  const day = weekdayOf(form.date)
  const classesThatDay = slots.filter(s => s.day === day).sort((a, b) => a.start_slot - b.start_slot)
  const slotById = Object.fromEntries(slots.map(s => [s.id, s]))

  const setDate = (date) => {
    const d = weekdayOf(date)
    setForm(f => ({ ...f, date, slotIds: slots.filter(s => s.day === d).map(s => s.id) }))
  }

  const toggle = (id) => setForm(f => ({
    ...f, slotIds: f.slotIds.includes(id) ? f.slotIds.filter(x => x !== id) : [...f.slotIds, id],
  }))

  const submit = async (e) => {
    e.preventDefault()
    if (!form.date || form.slotIds.length === 0 || !form.reason.trim()) {
      toast.error('Choose a date, at least one class and give a reason')
      return
    }
    setSaving(true)
    try {
      const { data, error } = await supabase.rpc('submit_leave_request', {
        p_date: form.date, p_slots: form.slotIds, p_type: form.type, p_reason: form.reason.trim(),
      })
      if (error) throw error
      toast.success(`Leave requested for ${data} class${data === 1 ? '' : 'es'}. The Coordinator has been notified.`)
      setForm({ type: form.type, date: '', slotIds: [], reason: '' })
      load()
    } catch (err) {
      toast.error(err.message || 'Failed to send the request')
    } finally {
      setSaving(false)
    }
  }

  const withdraw = async (id) => {
    const { error } = await supabase.rpc('cancel_leave_request', { p_ids: [id] })
    if (error) toast.error(error.message)
    else { toast.success('Request withdrawn'); load() }
  }

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>
  if (!semester) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
        <CalendarX2 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
        <p className="text-gray-600 font-medium">No semester yet</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Leave</h1>
        <p className="text-gray-500 text-sm mt-1">Ask for leave from your classes · {semester.name}</p>
      </div>

      <form onSubmit={submit} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5 space-y-4">
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1.5">Type of leave</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[
              { value: 'planned', label: 'Planned', hint: 'From tomorrow onward' },
              { value: 'emergency', label: 'Emergency', hint: 'Today, tomorrow or the past 7 days' },
            ].map(t => (
              <label key={t.value} className={`flex items-start border rounded-lg px-3 py-2 cursor-pointer ${form.type === t.value ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
                <input type="radio" name="leave-type" className="mt-1 mr-2" checked={form.type === t.value}
                  onChange={() => setForm({ type: t.value, date: '', slotIds: [], reason: form.reason })} />
                <span>
                  <span className="block text-sm font-medium text-gray-900">{t.label}</span>
                  <span className="block text-xs text-gray-500">{t.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="leave-date" className="block text-sm font-medium text-gray-700 mb-1.5">Date</label>
          <input id="leave-date" type="date" className="input-field sm:max-w-xs" value={form.date}
            min={range.min} max={range.max} onChange={(e) => setDate(e.target.value)} required />
        </div>

        {form.date && (
          <div>
            <p className="block text-sm font-medium text-gray-700 mb-1.5">Classes on {formatDate(form.date)}</p>
            {!day ? (
              <p className="text-sm text-gray-500">There are no classes at the weekend.</p>
            ) : classesThatDay.length === 0 ? (
              <p className="text-sm text-gray-500">You have no published classes that day.</p>
            ) : (
              <div className="space-y-2">
                {classesThatDay.map(s => (
                  <label key={s.id} className="flex items-center border border-gray-200 rounded-lg px-3 py-2 text-sm cursor-pointer hover:bg-gray-50">
                    <input type="checkbox" className="mr-3" checked={form.slotIds.includes(s.id)} onChange={() => toggle(s.id)} />
                    <span className="font-medium text-gray-900 mr-2">{s.course?.short_code}</span>
                    <span className="text-gray-600">{s.section?.name}{s.group ? ` (${s.group.name})` : ''} · {classTime(s)} · {s.room?.room_number}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <label htmlFor="leave-reason" className="block text-sm font-medium text-gray-700 mb-1.5">Reason</label>
          <textarea id="leave-reason" rows={3} className="input-field resize-none" maxLength={500} value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. Attending a conference" required />
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving || form.slotIds.length === 0} className="btn-primary flex items-center disabled:opacity-50">
            <Send className="w-4 h-4 mr-1.5" /> {saving ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </form>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">My requests</h2>
        </div>
        {requests.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-gray-500">No leave requests this semester.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {requests.map(r => {
              const s = slotById[r.timetable_slot_id]
              return (
                <li key={r.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <div className="flex-1 min-w-[14rem]">
                    <p className="text-sm font-medium text-gray-900">
                      {formatDate(r.date)} · {s ? classLabel(s) : 'A class'}
                    </p>
                    <p className="text-xs text-gray-500">
                      {r.leave_type === 'emergency' ? 'Emergency' : 'Planned'} · {r.reason}
                      {r.coordinator_note ? ` · Note: ${r.coordinator_note}` : ''}
                    </p>
                  </div>
                  <span className={`badge ${STATUS[r.status] || 'badge-gray'}`}>{r.status}</span>
                  {r.status === 'pending' && (
                    <button onClick={() => withdraw(r.id)} className="text-sm text-red-600 hover:text-red-800 flex items-center">
                      <Undo2 className="w-4 h-4 mr-1" /> Withdraw
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

export default LeavePage
