import { useEffect, useState } from 'react'
import { Gauge, Save } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { loadSemesters, currentSemester } from '../../lib/semesters'
import { formatDate } from '../../lib/dates'
import { loadSlots, personName } from '../../lib/classData'
import { DEFAULT_THRESHOLDS, LEVELS, levelFor, summarizeAttendance, thresholdProblem } from '../../lib/hours'
import LoadingSpinner from '../../components/LoadingSpinner'

// Hours each teacher still has to make up, against the department's thresholds.
// Reaching a level notifies the teacher (warning), the Coordinator (alert) and
// the HOD (critical).
const MissedHoursPage = () => {
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState([])
  const [semester, setSemester] = useState(null)
  const [teachers, setTeachers] = useState([])
  const [summary, setSummary] = useState({})
  const [config, setConfig] = useState(DEFAULT_THRESHOLDS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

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
      const [teachersRes, configRes, attRes] = await Promise.all([
        supabase.from('users').select('id, full_name, title_prefix').eq('department_id', profile.department_id)
          .eq('role', 'teacher').eq('is_active', true).order('full_name'),
        supabase.from('missed_hours_config').select('warning_threshold, alert_threshold, critical_threshold')
          .eq('department_id', profile.department_id).eq('semester_id', semester.id).maybeSingle(),
        supabase.from('class_attendance').select('timetable_slot_id, date, status')
          .gte('date', semester.start_date).lte('date', semester.end_date),
      ])
      for (const r of [teachersRes, configRes, attRes]) if (r.error) throw r.error
      const slots = await loadSlots((attRes.data || []).map(a => a.timetable_slot_id))
      setTeachers(teachersRes.data || [])
      setConfig({ ...DEFAULT_THRESHOLDS, ...(configRes.data || {}) })
      setSummary(summarizeAttendance((attRes.data || []).map(a => ({ ...a, slot: slots[a.timetable_slot_id] }))))
    } catch (err) {
      console.error('missed hours:', err)
      toast.error('Failed to load missed hours')
    } finally {
      setLoading(false)
    }
  }

  const saveConfig = async (e) => {
    e.preventDefault()
    const values = {
      warning_threshold: Number(config.warning_threshold),
      alert_threshold: Number(config.alert_threshold),
      critical_threshold: Number(config.critical_threshold),
    }
    const problem = thresholdProblem(values)
    if (problem) { toast.error(problem); return }
    setSaving(true)
    const { error } = await supabase.from('missed_hours_config').upsert({
      ...values, department_id: profile.department_id, semester_id: semester.id, set_by: profile.id,
    }, { onConflict: 'department_id,semester_id' })
    setSaving(false)
    if (error) toast.error(error.message)
    else toast.success('Thresholds saved. Teachers who reach a new level are notified.')
  }

  if (loading && !semester) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  const rows = teachers.map(t => ({ teacher: t, ...(summary[t.id] || { owed: 0, missed: 0, cancelled: 0, madeUp: 0, lastMissed: null }) }))
    .sort((a, b) => b.owed - a.owed || a.teacher.full_name.localeCompare(b.teacher.full_name))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Missed Hours</h1>
          <p className="text-gray-500 text-sm mt-1">Hours each teacher still has to make up this semester</p>
        </div>
        {semester && (
          <select aria-label="Semester" className="input-field sm:max-w-xs" value={semester.id} onChange={(e) => setSemester(semesters.find(s => s.id === e.target.value))}>
            {semesters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </div>

      <form onSubmit={saveConfig} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
        <h2 className="font-semibold text-gray-900 mb-3 flex items-center"><Gauge className="w-4 h-4 mr-2" /> Alert levels (hours to make up)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          {[
            ['warning_threshold', 'Warning: the teacher is told'],
            ['alert_threshold', 'Alert: you are told too'],
            ['critical_threshold', 'Critical: the HOD is told too'],
          ].map(([field, label]) => (
            <div key={field}>
              <label htmlFor={field} className="block text-sm font-medium text-gray-700 mb-1.5">{label}</label>
              <input id={field} type="number" min={1} max={200} className="input-field" value={config[field]}
                onChange={(e) => setConfig({ ...config, [field]: e.target.value })} />
            </div>
          ))}
          <button type="submit" disabled={saving} className="btn-primary flex items-center justify-center disabled:opacity-50">
            <Save className="w-4 h-4 mr-1.5" /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>

      {loading ? (
        <div className="flex items-center justify-center h-48"><LoadingSpinner size="lg" /></div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['Teacher', 'To make up', 'Missed', 'Cancelled (leave)', 'Made up', 'Level', 'Last missed'].map(h => (
                  <th key={h} className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map(r => {
                const level = LEVELS[levelFor(r.owed, config)]
                return (
                  <tr key={r.teacher.id}>
                    <td className="px-5 py-3 text-sm font-medium text-gray-900">{personName(r.teacher)}</td>
                    <td className="px-5 py-3 text-sm font-semibold text-gray-900">{r.owed} h</td>
                    <td className="px-5 py-3 text-sm text-gray-700">{r.missed} h</td>
                    <td className="px-5 py-3 text-sm text-gray-700">{r.cancelled} h</td>
                    <td className="px-5 py-3 text-sm text-gray-700">{r.madeUp} h</td>
                    <td className="px-5 py-3"><span className={`badge ${level.className}`}>{level.label}</span></td>
                    <td className="px-5 py-3 text-sm text-gray-700">{r.lastMissed ? formatDate(r.lastMissed) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default MissedHoursPage
