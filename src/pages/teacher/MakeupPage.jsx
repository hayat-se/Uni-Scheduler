import { useEffect, useState } from 'react'
import { CalendarClock, Check, X, Hourglass, Send } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchTeacherSchedule } from '../../lib/teacherData'
import { loadSemesters, currentSemester } from '../../lib/semesters'
import { addDays, formatDate, formatDateTime, todayIso } from '../../lib/dates'
import { slotRangeLabel, SLOTS } from '../../lib/timetable'
import { classLabel } from '../../lib/classData'
import { LEVELS, OWED, levelFor, slotHours } from '../../lib/hours'
import { isLiveMakeup } from '../../lib/makeup'
import LoadingSpinner from '../../components/LoadingSpinner'

const Section = ({ title, children, empty }) => (
  <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
    <div className="px-4 sm:px-5 py-3 border-b border-gray-100"><h2 className="font-semibold text-gray-900">{title}</h2></div>
    {children || <p className="px-5 py-6 text-center text-sm text-gray-500">{empty}</p>}
  </div>
)

const MakeupPage = () => {
  const { profile } = useAuth()
  const [semester, setSemester] = useState(null)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [declining, setDeclining] = useState(null)   // makeup being declined
  const [reason, setReason] = useState('')
  const [asking, setAsking] = useState(null)         // attendance row to ask a makeup for
  const [ask, setAsk] = useState({ prefs: [{ date: '', start_slot: '' }], message: '' })
  const [busy, setBusy] = useState(false)
  const today = todayIso()

  useEffect(() => {
    if (!profile?.department_id) return
    loadSemesters(profile.department_id)
      .then(list => { const s = currentSemester(list); setSemester(s); if (!s) setLoading(false) })
      .catch(() => { toast.error('Failed to load the semester'); setLoading(false) })
  }, [profile])

  useEffect(() => { if (semester) load() }, [semester])

  const load = async () => {
    try {
      const schedule = await fetchTeacherSchedule(profile.id, semester.id)
      const slotIds = schedule.slots.map(s => s.id)
      const none = { data: [] }
      const [attRes, makeupsRes, requestsRes, configRes] = await Promise.all([
        slotIds.length ? supabase.from('class_attendance').select('id, timetable_slot_id, date, status').in('timetable_slot_id', slotIds) : none,
        slotIds.length ? supabase.from('makeup_classes').select('*').in('original_slot_id', slotIds).order('new_slot_date') : none,
        supabase.from('makeup_requests').select('id, timetable_slot_id, missed_date, preferred_slots, message, status, coordinator_note, created_at')
          .eq('teacher_id', profile.id).order('created_at', { ascending: false }),
        supabase.from('missed_hours_config').select('warning_threshold, alert_threshold, critical_threshold')
          .eq('department_id', profile.department_id).eq('semester_id', semester.id).maybeSingle(),
      ])
      for (const r of [attRes, makeupsRes, requestsRes]) if (r.error) throw r.error
      const roomIds = [...new Set((makeupsRes.data || []).map(m => m.room_id).filter(Boolean))]
      const roomsRes = roomIds.length ? await supabase.from('rooms').select('id, room_number').in('id', roomIds) : none
      setData({
        slots: Object.fromEntries(schedule.slots.map(s => [s.id, s])),
        attendance: attRes.data || [],
        makeups: makeupsRes.data || [],
        requests: requestsRes.data || [],
        config: configRes.data || null,
        rooms: Object.fromEntries((roomsRes.data || []).map(r => [r.id, r.room_number])),
      })
    } catch (err) {
      console.error('makeup load:', err)
      toast.error('Failed to load your makeup classes')
    } finally {
      setLoading(false)
    }
  }

  const respond = async (makeup, accept) => {
    setBusy(true)
    try {
      const { error } = await supabase.rpc('respond_to_makeup', { p_id: makeup.id, p_accept: accept, p_reason: accept ? null : reason.trim() })
      if (error) throw error
      toast.success(accept ? 'Makeup class accepted' : 'Proposal declined. The Coordinator will suggest another time.')
      setDeclining(null)
      setReason('')
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const sendRequest = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const preferred = ask.prefs.filter(p => p.date && p.start_slot).map(p => ({ date: p.date, start_slot: Number(p.start_slot) }))
      const { error } = await supabase.rpc('request_makeup', {
        p_slot: asking.timetable_slot_id, p_missed_date: asking.date, p_preferred: preferred, p_message: ask.message.trim() || null,
      })
      if (error) throw error
      toast.success('Request sent to the Coordinator')
      setAsking(null)
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const withdrawRequest = async (id) => {
    const { error } = await supabase.rpc('close_makeup_request', { p_id: id, p_note: null })
    if (error) toast.error(error.message)
    else { toast.success('Request withdrawn'); load() }
  }

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>
  if (!semester || !data) return <p className="text-gray-500">No semester yet.</p>

  const { slots, attendance, makeups, requests, config, rooms } = data
  const owedRows = attendance.filter(a => OWED.includes(a.status)).sort((a, b) => a.date.localeCompare(b.date))
  const owedHours = owedRows.reduce((n, a) => n + slotHours(slots[a.timetable_slot_id]), 0)
  const level = LEVELS[levelFor(owedHours, config)]
  const live = makeups.filter(m => isLiveMakeup(m))
  const proposals = live.filter(m => m.teacher_response === 'pending')
  const upcoming = live.filter(m => m.teacher_response === 'accepted' && !m.outcome && m.new_slot_date >= today)
  const pendingRequests = requests.filter(r => r.status === 'pending')
  const key = (slotId, date) => `${slotId}|${date}`
  const covered = new Set([...live.map(m => key(m.original_slot_id, m.missed_date)), ...pendingRequests.map(r => key(r.timetable_slot_id, r.missed_date))])
  const toMakeUp = owedRows.filter(a => !covered.has(key(a.timetable_slot_id, a.date)))
  const history = makeups.filter(m => !live.includes(m) || m.outcome).sort((a, b) => b.new_slot_date.localeCompare(a.new_slot_date))
  const describe = (m) => {
    const s = slots[m.original_slot_id]
    return `${s ? classLabel(s) : 'Class'} · ${formatDate(m.new_slot_date)} ${slotRangeLabel(m.new_slot_start, m.new_slot_end)} · ${rooms[m.room_id] || ''}`
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Makeup Classes</h1>
        <p className="text-gray-500 text-sm mt-1">Missed classes, makeup proposals and your requests · {semester.name}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-sm text-gray-500">Hours to make up</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{owedHours}</p>
          <span className={`badge mt-2 ${level.className}`}>{level.label}</span>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-sm text-gray-500">Proposals to answer</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{proposals.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <p className="text-sm text-gray-500">Upcoming makeup classes</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">{upcoming.length}</p>
        </div>
      </div>

      <Section title="Proposed times waiting for your answer" empty="No proposals right now.">
        {proposals.length > 0 && (
          <ul className="divide-y divide-gray-100">
            {proposals.map(m => (
              <li key={m.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[14rem]">
                  <p className="text-sm font-medium text-gray-900">{describe(m)}</p>
                  <p className="text-xs text-gray-500 flex items-center"><Hourglass className="w-3 h-3 mr-1" />
                    Answer by {formatDateTime(m.recommendation_expires_at)} · replaces {formatDate(m.missed_date)}
                  </p>
                </div>
                <button onClick={() => respond(m, true)} disabled={busy} className="btn-success text-sm px-3 py-1.5 flex items-center"><Check className="w-4 h-4 mr-1" /> Accept</button>
                <button onClick={() => { setDeclining(m); setReason('') }} disabled={busy} className="btn-secondary text-sm px-3 py-1.5 flex items-center"><X className="w-4 h-4 mr-1" /> Decline</button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Upcoming makeup classes" empty="Nothing scheduled.">
        {upcoming.length > 0 && (
          <ul className="divide-y divide-gray-100">
            {upcoming.map(m => <li key={m.id} className="px-4 sm:px-5 py-3 text-sm text-gray-800">{describe(m)}</li>)}
          </ul>
        )}
      </Section>

      <Section title="Classes to make up" empty="You have no missed classes waiting for a makeup class.">
        {toMakeUp.length > 0 && (
          <ul className="divide-y divide-gray-100">
            {toMakeUp.map(a => {
              const s = slots[a.timetable_slot_id]
              return (
                <li key={a.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[14rem]">
                    <p className="text-sm font-medium text-gray-900">{s ? classLabel(s) : 'Class'} · {formatDate(a.date)}</p>
                    <p className="text-xs text-gray-500">{a.status === 'cancelled' ? 'Cancelled (leave)' : 'Missed'} · {slotHours(s)} hour{slotHours(s) === 1 ? '' : 's'}</p>
                  </div>
                  <button onClick={() => { setAsking(a); setAsk({ prefs: [{ date: '', start_slot: '' }], message: '' }) }}
                    className="btn-primary text-sm px-3 py-1.5 flex items-center"><CalendarClock className="w-4 h-4 mr-1" /> Ask for a makeup class</button>
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      <Section title="My makeup requests" empty="No requests.">
        {requests.length > 0 && (
          <ul className="divide-y divide-gray-100">
            {requests.map(r => {
              const s = slots[r.timetable_slot_id]
              return (
                <li key={r.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[14rem]">
                    <p className="text-sm font-medium text-gray-900">{s ? classLabel(s) : 'Class'} · missed {formatDate(r.missed_date)}</p>
                    <p className="text-xs text-gray-500">
                      {(r.preferred_slots || []).map(p => `${formatDate(p.date)} S${p.slot_number}`).join(', ') || 'No preferred times'}
                      {r.coordinator_note ? ` · Note: ${r.coordinator_note}` : ''}
                    </p>
                  </div>
                  <span className={`badge ${r.status === 'arranged' ? 'badge-success' : r.status === 'pending' ? 'badge-warning' : 'badge-gray'}`}>{r.status}</span>
                  {r.status === 'pending' && <button onClick={() => withdrawRequest(r.id)} className="text-sm text-red-600 hover:text-red-800">Withdraw</button>}
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      {history.length > 0 && (
        <Section title="History">
          <ul className="divide-y divide-gray-100">
            {history.map(m => (
              <li key={m.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3 text-sm">
                <span className="flex-1 min-w-[14rem] text-gray-800">{describe(m)}</span>
                <span className="badge badge-gray">
                  {m.outcome === 'held' ? 'held' : m.outcome === 'not_held' ? 'not held' : m.teacher_response === 'declined' ? 'declined' : 'expired'}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {declining && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md p-5 space-y-4" role="dialog" aria-modal="true" aria-labelledby="decline-title">
            <h3 id="decline-title" className="text-base font-semibold text-gray-900">Decline this time?</h3>
            <p className="text-sm text-gray-600">{describe(declining)}</p>
            <label htmlFor="decline-reason" className="block text-sm font-medium text-gray-700">Why does it not suit you?</label>
            <textarea id="decline-reason" rows={3} className="input-field resize-none" value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex space-x-3">
              <button onClick={() => setDeclining(null)} className="flex-1 btn-secondary">Cancel</button>
              <button onClick={() => respond(declining, false)} disabled={busy || !reason.trim()} className="flex-1 btn-danger disabled:opacity-50">Decline</button>
            </div>
          </div>
        </div>
      )}

      {asking && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <form onSubmit={sendRequest} className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md p-5 space-y-4" role="dialog" aria-modal="true" aria-labelledby="ask-title">
            <h3 id="ask-title" className="text-base font-semibold text-gray-900">Ask for a makeup class</h3>
            <p className="text-sm text-gray-600">{classLabel(slots[asking.timetable_slot_id])} · missed {formatDate(asking.date)}</p>
            <p className="text-sm font-medium text-gray-700">Times that suit you (optional)</p>
            {ask.prefs.map((p, i) => (
              <div key={i} className="grid grid-cols-2 gap-2">
                <input type="date" aria-label={`Preferred date ${i + 1}`} className="input-field" min={addDays(today, 1)} max={semester.end_date} value={p.date}
                  onChange={(e) => setAsk({ ...ask, prefs: ask.prefs.map((x, j) => j === i ? { ...x, date: e.target.value } : x) })} />
                <select aria-label={`Preferred start slot ${i + 1}`} className="input-field" value={p.start_slot}
                  onChange={(e) => setAsk({ ...ask, prefs: ask.prefs.map((x, j) => j === i ? { ...x, start_slot: e.target.value } : x) })}>
                  <option value="">Start slot</option>
                  {SLOTS.map(s => <option key={s.n} value={s.n}>S{s.n} ({s.label})</option>)}
                </select>
              </div>
            ))}
            {ask.prefs.length < 3 && (
              <button type="button" onClick={() => setAsk({ ...ask, prefs: [...ask.prefs, { date: '', start_slot: '' }] })} className="text-sm text-blue-600 hover:text-blue-800">+ Another time</button>
            )}
            <label htmlFor="ask-message" className="block text-sm font-medium text-gray-700">Message (optional)</label>
            <textarea id="ask-message" rows={2} className="input-field resize-none" value={ask.message} onChange={(e) => setAsk({ ...ask, message: e.target.value })} />
            <div className="flex space-x-3">
              <button type="button" onClick={() => setAsking(null)} className="flex-1 btn-secondary">Cancel</button>
              <button type="submit" disabled={busy} className="flex-1 btn-primary flex items-center justify-center disabled:opacity-50"><Send className="w-4 h-4 mr-1.5" /> Send</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

export default MakeupPage
