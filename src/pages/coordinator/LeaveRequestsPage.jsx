import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarX2, Check, X, ClipboardCopy, CalendarClock } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { formatDate, formatDateTime } from '../../lib/dates'
import { classLabel, classTime, loadSlots, personName } from '../../lib/classData'
import { cancellationAnnouncement, copyText } from '../../lib/announcement'
import LoadingSpinner from '../../components/LoadingSpinner'

// Leave requests of the department's teachers. A teacher's request for one day
// covers one or more classes; they are reviewed together.
const LeaveRequestsPage = () => {
  const { profile } = useAuth()
  const [requests, setRequests] = useState([])
  const [slots, setSlots] = useState({})
  const [tab, setTab] = useState('pending')
  const [loading, setLoading] = useState(true)
  const [reviewing, setReviewing] = useState(null) // { group, approve }
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (profile?.department_id) load() }, [profile])

  const load = async () => {
    try {
      const { data, error } = await supabase.from('leave_requests')
        .select('id, teacher_id, timetable_slot_id, date, leave_type, reason, status, coordinator_note, submitted_at, reviewed_at')
        .order('date', { ascending: false })
        .limit(300)
      if (error) throw error
      setRequests(data || [])
      setSlots(await loadSlots((data || []).map(r => r.timetable_slot_id)))
    } catch (err) {
      console.error('leave requests:', err)
      toast.error('Failed to load leave requests')
    } finally {
      setLoading(false)
    }
  }

  // One card per teacher, day, reason and status
  const groups = Object.values(requests
    .filter(r => (tab === 'pending' ? r.status === 'pending' : r.status !== 'pending'))
    .reduce((acc, r) => {
      const key = [r.teacher_id, r.date, r.leave_type, r.reason, r.status].join('|')
      ;(acc[key] ||= { key, ...r, items: [] }).items.push(r)
      return acc
    }, {}))
    .sort((a, b) => (tab === 'pending' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)))

  const review = async () => {
    setBusy(true)
    try {
      const { error } = await supabase.rpc('review_leave_request', {
        p_ids: reviewing.group.items.map(r => r.id), p_approve: reviewing.approve, p_note: note.trim() || null,
      })
      if (error) throw error
      toast.success(reviewing.approve ? 'Leave approved. The classes are marked cancelled and the teacher is notified.' : 'Leave rejected')
      setReviewing(null)
      setNote('')
      load()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const copyNotice = async (group) => {
    const text = group.items.map(r => {
      const s = slots[r.timetable_slot_id]
      return cancellationAnnouncement({
        code: s?.course?.short_code, courseName: s?.course?.name, section: s?.section?.name, group: s?.group?.name,
        teacher: personName(s?.teacher), date: r.date, startSlot: s?.start_slot, endSlot: s?.end_slot,
      })
    }).join('\n\n')
    if (await copyText(text)) toast.success('Notice copied. Paste it in the class Teams channel.')
  }

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  const pendingCount = requests.filter(r => r.status === 'pending').length

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Leave Requests</h1>
        <p className="text-gray-500 text-sm mt-1">Approve or reject teachers&apos; leave. Approved classes are marked cancelled and need a makeup class.</p>
      </div>

      <div className="flex space-x-2" role="tablist">
        {[['pending', `Pending (${pendingCount})`], ['reviewed', 'Reviewed']].map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value} onClick={() => setTab(value)}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === value ? 'bg-blue-600 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'}`}>
            {label}
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <CalendarX2 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">{tab === 'pending' ? 'No leave requests waiting for review' : 'No reviewed requests yet'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(g => {
            const first = slots[g.timetable_slot_id]
            return (
              <div key={g.key} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="font-semibold text-gray-900">{personName(first?.teacher) || 'Teacher'}</span>
                      <span className={`badge ${g.leave_type === 'emergency' ? 'badge-danger' : 'badge-info'}`}>{g.leave_type}</span>
                      {g.status !== 'pending' && <span className={`badge ${g.status === 'approved' ? 'badge-success' : 'badge-gray'}`}>{g.status}</span>}
                    </div>
                    <p className="text-sm text-gray-700">{formatDate(g.date)} · {g.reason}</p>
                    <ul className="mt-2 text-sm text-gray-600 space-y-0.5">
                      {g.items.map(r => {
                        const s = slots[r.timetable_slot_id]
                        return <li key={r.id}>{s ? `${classLabel(s)} · ${classTime(s)}` : 'A class'}</li>
                      })}
                    </ul>
                    <p className="text-xs text-gray-400 mt-2">
                      Asked {formatDateTime(g.submitted_at)}{g.coordinator_note ? ` · Note: ${g.coordinator_note}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {g.status === 'pending' ? (
                      <>
                        <button onClick={() => { setReviewing({ group: g, approve: true }); setNote('') }} className="btn-success text-sm px-3 py-1.5 flex items-center"><Check className="w-4 h-4 mr-1" /> Approve</button>
                        <button onClick={() => { setReviewing({ group: g, approve: false }); setNote('') }} className="btn-secondary text-sm px-3 py-1.5 flex items-center"><X className="w-4 h-4 mr-1" /> Reject</button>
                      </>
                    ) : g.status === 'approved' && (
                      <>
                        <button onClick={() => copyNotice(g)} className="btn-secondary text-sm px-3 py-1.5 flex items-center"><ClipboardCopy className="w-4 h-4 mr-1" /> Copy notice</button>
                        <Link to="/coordinator/makeup" className="btn-primary text-sm px-3 py-1.5 flex items-center"><CalendarClock className="w-4 h-4 mr-1" /> Arrange makeup</Link>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {reviewing && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md p-5 space-y-4" role="dialog" aria-modal="true" aria-labelledby="review-leave-title">
            <h3 id="review-leave-title" className="text-base font-semibold text-gray-900">
              {reviewing.approve ? 'Approve' : 'Reject'} leave for {reviewing.group.items.length} class{reviewing.group.items.length === 1 ? '' : 'es'}?
            </h3>
            {reviewing.approve && <p className="text-sm text-gray-600">The classes are marked cancelled and count as hours to make up.</p>}
            <label htmlFor="leave-note" className="block text-sm font-medium text-gray-700">Note for the teacher (optional)</label>
            <textarea id="leave-note" rows={3} className="input-field resize-none" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex space-x-3">
              <button onClick={() => setReviewing(null)} className="flex-1 btn-secondary">Cancel</button>
              <button onClick={review} disabled={busy} className={`flex-1 ${reviewing.approve ? 'btn-success' : 'btn-danger'} disabled:opacity-50`}>
                {busy ? 'Saving…' : reviewing.approve ? 'Approve' : 'Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default LeaveRequestsPage
