import { useEffect, useState } from 'react'
import { ScrollText } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { formatDateTime } from '../../lib/dates'
import LoadingSpinner from '../../components/LoadingSpinner'

const ENTITIES = ['all', 'users', 'department_settings', 'course_assignments', 'special_groups', 'leave_requests',
  'makeup_classes', 'missed_hours_config', 'availability_refresh_requests']

// The system audit log written by database triggers (admins only)
const ActivityLogPage = () => {
  const [rows, setRows] = useState([])
  const [people, setPeople] = useState({})
  const [entity, setEntity] = useState('all')
  const [loading, setLoading] = useState(true)

  useEffect(() => { load() }, [entity])

  const load = async () => {
    setLoading(true)
    try {
      let query = supabase.from('audit_log').select('id, user_id, action, entity_type, entity_id, new_values, created_at')
        .order('created_at', { ascending: false }).limit(200)
      if (entity !== 'all') query = query.eq('entity_type', entity)
      const { data, error } = await query
      if (error) throw error
      const ids = [...new Set((data || []).map(r => r.user_id).filter(Boolean))]
      const usersRes = ids.length ? await supabase.from('users').select('id, full_name, role').in('id', ids) : { data: [] }
      setPeople(Object.fromEntries((usersRes.data || []).map(u => [u.id, u])))
      setRows(data || [])
    } catch (err) {
      console.error('audit log:', err)
      toast.error('Failed to load the activity log')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Activity Log</h1>
          <p className="text-gray-500 text-sm mt-1">The latest 200 changes to accounts, settings, assignments, groups, leave and makeup classes</p>
        </div>
        <select aria-label="Kind of record" className="input-field sm:max-w-xs" value={entity} onChange={(e) => setEntity(e.target.value)}>
          {ENTITIES.map(e => <option key={e} value={e}>{e === 'all' ? 'Everything' : e.replace(/_/g, ' ')}</option>)}
        </select>
      </div>
      {loading ? (
        <div className="flex items-center justify-center h-48"><LoadingSpinner size="lg" /></div>
      ) : rows.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <ScrollText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">No activity recorded yet</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>{['When', 'Who', 'Action', 'Record'].map(h => <th key={h} className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map(r => (
                <tr key={r.id}>
                  <td className="px-5 py-2 whitespace-nowrap text-gray-600">{formatDateTime(r.created_at)}</td>
                  <td className="px-5 py-2 text-gray-800">{people[r.user_id]?.full_name || 'System'}</td>
                  <td className="px-5 py-2"><span className="badge badge-gray">{r.action}</span></td>
                  <td className="px-5 py-2 text-gray-600">{r.entity_type.replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default ActivityLogPage
