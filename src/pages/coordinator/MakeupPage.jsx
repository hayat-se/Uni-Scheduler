import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, ClipboardCopy, Check, X, Trash2, Sparkles, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { loadSemesters, currentSemester } from '../../lib/semesters'
import { addDays, formatDate, formatDateTime, todayIso, weekdayOf } from '../../lib/dates'
import { SLOTS, slotRangeLabel } from '../../lib/timetable'
import { classLabel, classTime, loadSemesterClasses, loadSlots, personName, withOriginal } from '../../lib/classData'
import { OWED, slotHours } from '../../lib/hours'
import { isLiveMakeup, makeupClash, makeupContext, recommendMakeupTimes, roomsFor } from '../../lib/makeup'
import { copyText, makeupAnnouncement } from '../../lib/announcement'
import LoadingSpinner from '../../components/LoadingSpinner'

const Panel = ({ title, count, children }) => (
  <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
    <div className="px-4 sm:px-5 py-3 border-b border-gray-100 flex items-center justify-between">
      <h2 className="font-semibold text-gray-900">{title}</h2>
      <span className="badge badge-gray">{count}</span>
    </div>
    {count === 0 ? <p className="px-5 py-5 text-center text-sm text-gray-500">Nothing here.</p> : <ul className="divide-y divide-gray-100">{children}</ul>}
  </div>
)

// Makeup classes for missed and cancelled classes: suggest a time to the
// teacher (they have 48 hours to accept) or schedule it directly, answer
// teachers' requests, and record whether each makeup class was held.
const MakeupPage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [semester, setSemester] = useState(null)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [arranging, setArranging] = useState(null) // { slot, missedDate, request }
  const [unavailable, setUnavailable] = useState(new Set())
  const [form, setForm] = useState({ date: '', start: '', room: '', mode: 'recommended', note: '' })
  const [busy, setBusy] = useState(false)
  const today = todayIso()

  useEffect(() => {
    if (!profile?.department_id) return
    loadSemesters(profile.department_id).then(list => {
      setSemesters(list)
      const s = currentSemester(list)
      setSemester(s)
      if (!s) setLoading(false)
    }).catch(() => { toast.error('Failed to load semesters'); setLoading(false) })
  }, [profile])

  useEffect(() => { if (semester) load() }, [semester])

  const load = async () => {
    setLoading(true)
    try {
      const [classes, attRes, makeupsRes, requestsRes, roomsRes, leaveRes] = await Promise.all([
        loadSemesterClasses(semester.id),
        supabase.from('class_attendance').select('id, timetable_slot_id, date, status').in('status', OWED)
          .gte('date', semester.start_date).lte('date', semester.end_date),
        supabase.from('makeup_classes').select('*').gte('missed_date', semester.start_date).order('new_slot_date'),
        supabase.from('makeup_requests').select('id, teacher_id, timetable_slot_id, missed_date, preferred_slots, message, created_at').eq('status', 'pending'),
        supabase.from('rooms').select('id, room_number, type, capacity').eq('department_id', profile.department_id).eq('is_active', true).order('room_number'),
        supabase.from('leave_requests').select('teacher_id, date').eq('status', 'approved').gte('date', today),
      ])
      for (const r of [attRes, makeupsRes, requestsRes, roomsRes, leaveRes]) if (r.error) throw r.error
      const slots = Object.fromEntries(classes.map(c => [c.id, c]))
      const missing = [...(attRes.data || []).map(a => a.timetable_slot_id), ...(makeupsRes.data || []).map(m => m.original_slot_id)]
        .filter(id => !slots[id])
      Object.assign(slots, await loadSlots(missing))
      setData({
        classes,
        slots,
        owed: (attRes.data || []).sort((a, b) => a.date.localeCompare(b.date)),
        makeups: withOriginal(makeupsRes.data || [], slots),
        requests: requestsRes.data || [],
        rooms: roomsRes.data || [],
        leave: leaveRes.data || [],
      })
    } catch (err) {
      console.error('makeup load:', err)
      toast.error('Failed to load makeup classes')
    } finally {
      setLoading(false)
    }
  }

  const live = useMemo(() => (data ? data.makeups.filter(m => isLiveMakeup(m)) : []), [data])

  const ctx = useMemo(() => {
    if (!data || !arranging) return null
    const leave = new Set(data.leave.filter(l => l.teacher_id === arranging.slot.teacher_id).map(l => l.date))
    return makeupContext({ weekly: data.classes, makeups: live, leave })
  }, [data, arranging, live])

  const lastDate = semester ? [addDays(today, 21), semester.end_date].sort()[0] : today
  const recommendations = useMemo(() => (ctx ? recommendMakeupTimes({
    ctx, target: arranging.slot, rooms: data.rooms, from: addDays(today, 1), to: lastDate,
    unavailable, preferred: arranging.request?.preferred_slots || [],
  }) : []), [ctx, unavailable])

  const openArrange = async (slot, missedDate, request = null) => {
    setArranging({ slot, missedDate, request })
    setForm({ date: '', start: '', room: '', mode: 'recommended', note: '' })
    setUnavailable(new Set())
    if (slot.teacher_id) {
      const { data: rows } = await supabase.from('teacher_availability').select('day, slot_number')
        .eq('teacher_id', slot.teacher_id).eq('semester_id', semester.id).eq('is_available', false)
      setUnavailable(new Set((rows || []).map(r => `${r.day}-${r.slot_number}`)))
    }
  }

  const length = arranging ? arranging.slot.end_slot - arranging.slot.start_slot + 1 : 0
  const start = Number(form.start)
  const problem = arranging && form.date && start && form.room
    ? makeupClash(ctx, arranging.slot, { date: form.date, start, end: start + length - 1, roomId: form.room })
    : null

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const { error } = await supabase.from('makeup_classes').insert([{
        original_slot_id: arranging.slot.id,
        missed_date: arranging.missedDate,
        new_slot_date: form.date,
        new_slot_day: weekdayOf(form.date),
        new_slot_start: start,
        new_slot_end: start + length - 1,
        room_id: form.room,
        mode: form.mode,
        makeup_request_id: arranging.request?.id || null,
        note: form.note.trim() || null,
      }])
      if (error) throw error
      toast.success(form.mode === 'manual' ? 'Makeup class scheduled. The teacher has been notified.' : 'Time proposed. The teacher has 48 hours to accept it.')
      setArranging(null)
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const setOutcome = async (m, outcome) => {
    const { error } = await supabase.from('makeup_classes').update({ outcome }).eq('id', m.id)
    if (error) toast.error(error.message)
    else { toast.success(outcome === 'held' ? 'Marked as held: the missed hours are made up' : 'Marked as not held'); load() }
  }

  const withdraw = async (m) => {
    const { error } = await supabase.from('makeup_classes').delete().eq('id', m.id)
    if (error) toast.error(error.message)
    else { toast.success('Proposal withdrawn'); load() }
  }

  const declineRequest = async (r) => {
    const note = window.prompt('Note for the teacher (optional)') ?? null
    const { error } = await supabase.rpc('close_makeup_request', { p_id: r.id, p_note: note })
    if (error) toast.error(error.message)
    else { toast.success('Request declined'); load() }
  }

  const copyAnnouncement = async (m) => {
    const s = m.original
    const room = data.rooms.find(r => r.id === m.room_id)
    const text = makeupAnnouncement({
      code: s?.course?.short_code, courseName: s?.course?.name, section: s?.section?.name, group: s?.group?.name,
      teacher: personName(s?.teacher), date: m.new_slot_date, startSlot: m.new_slot_start, endSlot: m.new_slot_end,
      room: room?.room_number || '', missedDate: m.missed_date,
    })
    if (await copyText(text)) toast.success('Announcement copied. Paste it in the class Teams channel.')
  }

  if (loading && !data) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>
  if (!semester || !data) return <p className="text-gray-500">No semester yet.</p>

  const { slots, owed, requests, rooms } = data
  const key = (slotId, date) => `${slotId}|${date}`
  const covered = new Set([...live.map(m => key(m.original_slot_id, m.missed_date)), ...requests.map(r => key(r.timetable_slot_id, r.missed_date))])
  const toArrange = owed.filter(a => slots[a.timetable_slot_id] && !covered.has(key(a.timetable_slot_id, a.date)))
  const proposals = live.filter(m => m.teacher_response === 'pending')
  const scheduled = live.filter(m => m.teacher_response === 'accepted' && !m.outcome)
  const roomName = (id) => rooms.find(r => r.id === id)?.room_number || ''
  const when = (m) => `${formatDate(m.new_slot_date)} ${slotRangeLabel(m.new_slot_start, m.new_slot_end)} · ${roomName(m.room_id)}`
  const pool = arranging ? roomsFor(arranging.slot, rooms) : []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Makeup Classes</h1>
          <p className="text-gray-500 text-sm mt-1">Arrange makeup classes for missed and cancelled classes</p>
        </div>
        <select aria-label="Semester" className="input-field sm:max-w-xs" value={semester.id} onChange={(e) => setSemester(semesters.find(s => s.id === e.target.value))}>
          {semesters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>

      <Panel title="Teacher requests" count={requests.length}>
        {requests.map(r => {
          const s = slots[r.timetable_slot_id]
          return (
            <li key={r.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[14rem]">
                <p className="text-sm font-medium text-gray-900">{personName(s?.teacher)} · {s ? classLabel(s) : 'Class'} · missed {formatDate(r.missed_date)}</p>
                <p className="text-xs text-gray-500">
                  Prefers: {(r.preferred_slots || []).map(p => `${formatDate(p.date)} S${p.slot_number}`).join(', ') || 'any time'}
                  {r.message ? ` · "${r.message}"` : ''}
                </p>
              </div>
              {s && <button onClick={() => openArrange(s, r.missed_date, r)} className="btn-primary text-sm px-3 py-1.5">Arrange</button>}
              <button onClick={() => declineRequest(r)} className="btn-secondary text-sm px-3 py-1.5">Decline</button>
            </li>
          )
        })}
      </Panel>

      <Panel title="Waiting for a makeup class" count={toArrange.length}>
        {toArrange.map(a => {
          const s = slots[a.timetable_slot_id]
          return (
            <li key={a.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[14rem]">
                <p className="text-sm font-medium text-gray-900">{classLabel(s)} · {formatDate(a.date)} ({classTime(s)})</p>
                <p className="text-xs text-gray-500">{personName(s.teacher)} · {a.status === 'cancelled' ? 'cancelled (leave)' : 'missed'} · {slotHours(s)} h</p>
              </div>
              <button onClick={() => openArrange(s, a.date)} className="btn-primary text-sm px-3 py-1.5 flex items-center"><CalendarClock className="w-4 h-4 mr-1" /> Arrange</button>
            </li>
          )
        })}
      </Panel>

      <Panel title="Proposed, waiting for the teacher" count={proposals.length}>
        {proposals.map(m => (
          <li key={m.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[14rem]">
              <p className="text-sm font-medium text-gray-900">{classLabel(m.original)} · {when(m)}</p>
              <p className="text-xs text-gray-500">{personName(m.original?.teacher)} · answer due {formatDateTime(m.recommendation_expires_at)}</p>
            </div>
            <button onClick={() => withdraw(m)} className="text-sm text-red-600 hover:text-red-800 flex items-center"><Trash2 className="w-4 h-4 mr-1" /> Withdraw</button>
          </li>
        ))}
      </Panel>

      <Panel title="Scheduled" count={scheduled.length}>
        {scheduled.map(m => (
          <li key={m.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[14rem]">
              <p className="text-sm font-medium text-gray-900">{classLabel(m.original)} · {when(m)}</p>
              <p className="text-xs text-gray-500">{personName(m.original?.teacher)} · replaces {formatDate(m.missed_date)}</p>
            </div>
            <button onClick={() => copyAnnouncement(m)} className="btn-secondary text-sm px-3 py-1.5 flex items-center"><ClipboardCopy className="w-4 h-4 mr-1" /> Teams post</button>
            {m.new_slot_date <= today && (
              <>
                <button onClick={() => setOutcome(m, 'held')} className="btn-success text-sm px-3 py-1.5 flex items-center"><Check className="w-4 h-4 mr-1" /> Held</button>
                <button onClick={() => setOutcome(m, 'not_held')} className="btn-secondary text-sm px-3 py-1.5 flex items-center"><X className="w-4 h-4 mr-1" /> Not held</button>
              </>
            )}
          </li>
        ))}
      </Panel>

      {arranging && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <form onSubmit={save} className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-2xl max-h-[92vh] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="arrange-title">
            <div className="px-5 py-4 border-b border-gray-200">
              <h3 id="arrange-title" className="text-base font-semibold text-gray-900">Makeup class for {classLabel(arranging.slot)}</h3>
              <p className="text-sm text-gray-500">{personName(arranging.slot.teacher)} · missed {formatDate(arranging.missedDate)} · {length} slot{length === 1 ? '' : 's'}</p>
            </div>
            <div className="px-5 py-4 space-y-4 overflow-y-auto text-sm">
              <div>
                <p className="font-medium text-gray-700 mb-2 flex items-center"><Sparkles className="w-4 h-4 mr-1.5 text-purple-600" /> Suggested times (next 3 weeks)</p>
                {recommendations.length === 0 ? (
                  <p className="text-gray-500">No free time found. Choose one below.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {recommendations.map(r => {
                      const selected = form.date === r.date && start === r.start_slot && form.room === r.room.id
                      return (
                        <button type="button" key={`${r.date}-${r.start_slot}`}
                          onClick={() => setForm({ ...form, date: r.date, start: String(r.start_slot), room: r.room.id })}
                          className={`text-left border rounded-lg px-3 py-2 ${selected ? 'border-purple-500 bg-purple-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                          <span className="block font-medium text-gray-900">{formatDate(r.date)} · {slotRangeLabel(r.start_slot, r.end_slot)}</span>
                          <span className="block text-xs text-gray-500">{r.room.room_number}{r.notes.length ? ` · ${r.notes.join(' · ')}` : ''}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="mk-date" className="block font-medium text-gray-700 mb-1">Date</label>
                  <input id="mk-date" type="date" required className="input-field" min={today} max={semester.end_date} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                </div>
                <div>
                  <label htmlFor="mk-start" className="block font-medium text-gray-700 mb-1">Start slot</label>
                  <select id="mk-start" required className="input-field" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })}>
                    <option value="">Choose</option>
                    {SLOTS.filter(s => s.n + length - 1 <= SLOTS.length).map(s => <option key={s.n} value={s.n}>S{s.n} ({slotRangeLabel(s.n, s.n + length - 1)})</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="mk-room" className="block font-medium text-gray-700 mb-1">Room</label>
                  <select id="mk-room" required className="input-field" value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })}>
                    <option value="">Choose</option>
                    {pool.map(r => <option key={r.id} value={r.id}>{r.room_number}</option>)}
                  </select>
                </div>
              </div>
              {problem && (
                <p className="flex items-start text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"><AlertTriangle className="w-4 h-4 mr-1.5 mt-0.5 flex-shrink-0" /> Not possible: {problem}.</p>
              )}
              <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <legend className="font-medium text-gray-700 mb-1">How</legend>
                {[
                  ['recommended', 'Suggest it to the teacher', 'They accept or decline within 48 hours'],
                  ['manual', 'Schedule it directly', 'Already agreed with the teacher'],
                ].map(([value, label, hint]) => (
                  <label key={value} className={`flex items-start border rounded-lg px-3 py-2 cursor-pointer ${form.mode === value ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
                    <input type="radio" name="mk-mode" className="mt-1 mr-2" checked={form.mode === value} onChange={() => setForm({ ...form, mode: value })} />
                    <span><span className="block font-medium text-gray-900">{label}</span><span className="block text-xs text-gray-500">{hint}</span></span>
                  </label>
                ))}
              </fieldset>
              <div>
                <label htmlFor="mk-note" className="block font-medium text-gray-700 mb-1">Note (optional)</label>
                <input id="mk-note" className="input-field" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-4 border-t border-gray-200">
              <button type="button" onClick={() => setArranging(null)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={busy || !!problem || !form.date || !form.start || !form.room} className="btn-primary disabled:opacity-50">
                {busy ? 'Saving…' : form.mode === 'manual' ? 'Schedule' : 'Send to the teacher'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

export default MakeupPage
