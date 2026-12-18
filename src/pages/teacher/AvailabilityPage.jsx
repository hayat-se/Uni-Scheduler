import { useEffect, useState } from 'react'
import { formatDateTime } from '../../lib/dates'
import { CalendarCheck, Save, RotateCcw } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { fetchSemesters } from '../../lib/teacherData'
import { DAYS, SLOTS, isJummaSlot } from '../../lib/timetable'
import LoadingSpinner from '../../components/LoadingSpinner'

// A slot with no saved row counts as available, so only unavailable slots are stored.
const key = (day, n) => `${day}-${n}`

const AvailabilityPage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [semesterId, setSemesterId] = useState('')
  const [unavailable, setUnavailable] = useState(new Set())
  const [saved, setSaved] = useState(new Set())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!profile?.department_id) return
    fetchSemesters(profile.department_id)
      .then(data => {
        setSemesters(data)
        if (data.length) setSemesterId(data[0].id)
        else setLoading(false)
      })
      .catch(() => { toast.error('Failed to load semesters'); setLoading(false) })
  }, [profile])

  // An open request from the Coordinator to review availability
  const [refreshRequest, setRefreshRequest] = useState(null)
  useEffect(() => {
    if (!semesterId) return
    supabase.from('availability_refresh_requests').select('deadline, message')
      .eq('semester_id', semesterId).gt('deadline', new Date().toISOString())
      .order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => setRefreshRequest(data?.[0] || null))
  }, [semesterId])

  useEffect(() => {
    if (!semesterId || !profile?.id) return
    const load = async () => {
      setLoading(true)
      const { data, error } = await supabase
        .from('teacher_availability')
        .select('day, slot_number, is_available')
        .eq('teacher_id', profile.id)
        .eq('semester_id', semesterId)
      if (error) toast.error('Failed to load your availability')
      const set = new Set((data || []).filter(r => !r.is_available).map(r => key(r.day, r.slot_number)))
      setUnavailable(set)
      setSaved(new Set(set))
      setLoading(false)
    }
    load()
  }, [semesterId, profile])

  const dirty = unavailable.size !== saved.size || [...unavailable].some(k => !saved.has(k))

  const toggle = (day, n) => {
    if (isJummaSlot(day, n)) return
    setUnavailable(prev => {
      const next = new Set(prev)
      next.has(key(day, n)) ? next.delete(key(day, n)) : next.add(key(day, n))
      return next
    })
  }

  // Clicking a day name marks the whole day unavailable, or available again if it already is
  const toggleDay = (day) => {
    const cells = SLOTS.filter(s => !isJummaSlot(day, s.n)).map(s => key(day, s.n))
    const allOff = cells.every(k => unavailable.has(k))
    setUnavailable(prev => {
      const next = new Set(prev)
      cells.forEach(k => (allOff ? next.delete(k) : next.add(k)))
      return next
    })
  }

  const save = async () => {
    setSaving(true)
    try {
      const { error: delError } = await supabase
        .from('teacher_availability')
        .delete()
        .eq('teacher_id', profile.id)
        .eq('semester_id', semesterId)
      if (delError) throw delError

      if (unavailable.size > 0) {
        const rows = [...unavailable].map(k => {
          const [day, n] = k.split('-')
          return { teacher_id: profile.id, semester_id: semesterId, day, slot_number: Number(n), is_available: false }
        })
        const { error } = await supabase.from('teacher_availability').insert(rows)
        if (error) throw error
      }
      setSaved(new Set(unavailable))
      toast.success('Availability saved')
    } catch (err) {
      toast.error(`Failed to save availability: ${err.message}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Availability</h1>
        <p className="text-gray-500 text-sm mt-1">
          Mark the slots when you cannot teach. The Coordinator is warned before scheduling you then.
        </p>
      </div>

      {refreshRequest && (
        <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-3 text-sm">
          The Coordinator asked you to review your availability by <strong>{formatDateTime(refreshRequest.deadline)}</strong>
          {refreshRequest.message ? `: ${refreshRequest.message}` : '.'}
        </div>
      )}

      {semesters.length === 0 && !loading ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <CalendarCheck className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-600 font-medium">No semesters yet</p>
          <p className="text-sm text-gray-400 mt-1">Your department has not set up a semester yet.</p>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 flex flex-col sm:flex-row sm:items-end gap-4 justify-between">
            <div className="sm:w-72">
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Semester</label>
              <select value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="input-field"
                disabled={dirty}>
                {semesters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500 mr-2">
                {unavailable.size} slot{unavailable.size === 1 ? '' : 's'} unavailable
              </span>
              <button onClick={() => setUnavailable(new Set(saved))} disabled={!dirty || saving}
                className="btn-secondary flex items-center text-sm disabled:opacity-50">
                <RotateCcw className="w-4 h-4 mr-1.5" /> Undo changes
              </button>
              <button onClick={save} disabled={!dirty || saving}
                className="btn-primary flex items-center text-sm disabled:opacity-50">
                <Save className="w-4 h-4 mr-1.5" /> {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center h-48"><LoadingSpinner size="lg" /></div>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full border-collapse">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 uppercase border-b border-r border-gray-200 w-24">Day</th>
                      {SLOTS.map(slot => (
                        <th key={slot.n} className="px-2 py-3 text-center text-xs font-semibold text-gray-500 border-b border-r border-gray-200 min-w-[80px]">
                          <div>S{slot.n}</div>
                          <div className="font-normal text-gray-400">{slot.label}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map(day => (
                      <tr key={day} className="border-b border-gray-100">
                        <td className="border-r border-gray-200 bg-gray-50">
                          <button onClick={() => toggleDay(day)} title="Toggle the whole day"
                            className="w-full px-3 py-2 text-left text-xs font-semibold text-gray-700 hover:text-emerald-700">
                            {day.slice(0, 3).toUpperCase()}
                          </button>
                        </td>
                        {SLOTS.map(({ n }) => {
                          if (isJummaSlot(day, n)) {
                            return n === 5 ? (
                              <td key={n} colSpan={2} className="px-2 py-2 text-center border-r border-gray-200 bg-green-50">
                                <span className="text-xs text-green-700 font-medium">Jumma Break</span>
                              </td>
                            ) : null
                          }
                          const off = unavailable.has(key(day, n))
                          return (
                            <td key={n} className="p-1 border-r border-gray-200">
                              <button onClick={() => toggle(day, n)}
                                className={`w-full h-12 rounded-lg text-xs font-medium transition-colors ${
                                  off ? 'bg-red-100 text-red-700 hover:bg-red-200'
                                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                }`}>
                                {off ? 'Unavailable' : 'Available'}
                              </button>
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
          <p className="text-xs text-gray-400">Click a slot to switch it, or a day name to switch the whole day.</p>
        </>
      )}
    </div>
  )
}

export default AvailabilityPage
