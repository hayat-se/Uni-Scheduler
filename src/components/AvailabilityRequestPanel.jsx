import { useEffect, useState } from 'react'
import { BellRing, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { formatDateTime } from '../lib/dates'

// The Coordinator asks every teacher to review their availability by a deadline
// (LVE-6). The database notifies the teachers.
const AvailabilityRequestPanel = ({ profile, semesterId }) => {
  const [active, setActive] = useState(null)
  const [form, setForm] = useState({ deadline: '', message: '' })
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (semesterId) load() }, [semesterId])

  const load = async () => {
    const { data } = await supabase.from('availability_refresh_requests')
      .select('id, deadline, message, created_at').eq('semester_id', semesterId)
      .gt('deadline', new Date().toISOString()).order('created_at', { ascending: false }).limit(1)
    setActive(data?.[0] || null)
  }

  const send = async (e) => {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.from('availability_refresh_requests').insert([{
      department_id: profile.department_id, semester_id: semesterId, requested_by: profile.id,
      deadline: new Date(form.deadline).toISOString(), message: form.message.trim() || null,
    }])
    setBusy(false)
    if (error) { toast.error(error.message); return }
    toast.success('Teachers have been asked to update their availability')
    setOpen(false)
    setForm({ deadline: '', message: '' })
    load()
  }

  const withdraw = async () => {
    const { error } = await supabase.from('availability_refresh_requests').delete().eq('id', active.id)
    if (error) toast.error(error.message)
    else { toast.success('Request withdrawn'); setActive(null) }
  }

  if (!semesterId) return null

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-3 sm:p-4">
      {active ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <BellRing className="w-4 h-4 text-blue-600" />
          <span className="flex-1 text-gray-700">
            Teachers were asked to update their availability by <strong>{formatDateTime(active.deadline)}</strong>
            {active.message ? `: "${active.message}"` : '.'}
          </span>
          <button onClick={withdraw} className="text-red-600 hover:text-red-800 flex items-center"><Trash2 className="w-4 h-4 mr-1" /> Withdraw</button>
        </div>
      ) : open ? (
        <form onSubmit={send} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-sm">
          <div>
            <label htmlFor="refresh-deadline" className="block font-medium text-gray-700 mb-1">Deadline</label>
            <input id="refresh-deadline" type="datetime-local" required className="input-field" value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="refresh-message" className="block font-medium text-gray-700 mb-1">Message (optional)</label>
            <input id="refresh-message" className="input-field" maxLength={300} value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="e.g. Timetables are drafted next week" />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary flex-1">Cancel</button>
            <button type="submit" disabled={busy} className="btn-primary flex-1 disabled:opacity-50">Send</button>
          </div>
        </form>
      ) : (
        <button onClick={() => setOpen(true)} className="btn-secondary text-sm flex items-center">
          <BellRing className="w-4 h-4 mr-1.5" /> Ask teachers to update their availability
        </button>
      )}
    </div>
  )
}

export default AvailabilityRequestPanel
