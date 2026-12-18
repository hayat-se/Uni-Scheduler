import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { Shield, ShieldCheck, ShieldOff, AlertTriangle, X } from 'lucide-react'
import LoadingSpinner from '../../components/LoadingSpinner'
import toast from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'

const HODSettingsPage = () => {
  const { profile } = useAuth()
  const [settings, setSettings] = useState(null)
  const [coordinator, setCoordinator] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showConfirmModal, setShowConfirmModal] = useState(false)

  useEffect(() => {
    if (profile?.department_id) {
      fetchSettings()
      fetchCoordinator()
    }
  }, [profile])

  const fetchSettings = async () => {
    try {
      const { data, error } = await supabase
        .from('department_settings')
        .select('*')
        .eq('department_id', profile.department_id)
        .maybeSingle()

      if (error) throw error

      if (!data) {
        // Create default settings if not exists
        const { data: newSettings } = await supabase
          .from('department_settings')
          .insert([{ department_id: profile.department_id, coordinator_autonomy: false }])
          .select()
          .single()
        setSettings(newSettings)
      } else {
        setSettings(data)
      }
    } catch (err) {
      console.error(err)
      toast.error('Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

  const fetchCoordinator = async () => {
    try {
      const { data: dept } = await supabase
        .from('departments')
        .select('coordinator_id')
        .eq('id', profile.department_id)
        .maybeSingle()

      if (dept?.coordinator_id) {
        const { data: coord } = await supabase
          .from('users')
          .select('id, full_name, title_prefix, email')
          .eq('id', dept.coordinator_id)
          .maybeSingle()
        setCoordinator(coord)
      }
    } catch (err) {
      console.error(err)
    }
  }

  const handleToggleAutonomy = async (enable) => {
    if (enable) {
      // Show confirmation dialog before enabling
      setShowConfirmModal(true)
    } else {
      // Disable immediately
      await applyAutonomyChange(false)
    }
  }

  const applyAutonomyChange = async (enable) => {
    setSaving(true)
    try {
      const { error } = await supabase
        .from('department_settings')
        .update({
          coordinator_autonomy: enable,
          autonomy_granted_by: enable ? profile.id : null,
          autonomy_granted_at: enable ? new Date().toISOString() : null,
        })
        .eq('department_id', profile.department_id)

      if (error) throw error

      setSettings(prev => ({
        ...prev,
        coordinator_autonomy: enable,
        autonomy_granted_by: enable ? profile.id : null,
        autonomy_granted_at: enable ? new Date().toISOString() : null,
      }))

      toast.success(enable
        ? 'Coordinator autonomy enabled. The Coordinator now edits timetables directly.'
        : 'Coordinator autonomy revoked. Timetable changes now come to you for approval.'
      )
      setShowConfirmModal(false)
    } catch (err) {
      toast.error('Failed to update settings')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="flex items-center justify-center h-64"><LoadingSpinner size="lg" /></div>

  const autonomyEnabled = settings?.coordinator_autonomy

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Department Settings</h1>
        <p className="text-gray-500 text-sm mt-1">Manage coordinator permissions and department configuration</p>
      </div>

      {/* Coordinator Info */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Department Coordinator</h2>
        {coordinator ? (
          <div className="flex items-center space-x-3">
            <div className="w-11 h-11 bg-indigo-100 rounded-full flex items-center justify-center flex-shrink-0">
              <span className="text-indigo-700 font-semibold">
                {coordinator.full_name.charAt(0)}
              </span>
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-900">
                {coordinator.title_prefix} {coordinator.full_name}
              </p>
              <p className="text-xs text-gray-500">{coordinator.email}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-500">No coordinator assigned to this department yet.</p>
        )}
      </div>

      {/* Coordinator Autonomy Toggle */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-start space-x-3">
            <div className={`p-2 rounded-lg ${autonomyEnabled ? 'bg-green-100' : 'bg-gray-100'}`}>
              {autonomyEnabled
                ? <ShieldCheck className="w-6 h-6 text-green-600" />
                : <ShieldOff className="w-6 h-6 text-gray-500" />
              }
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">Coordinator Autonomy</h2>
              <p className="text-sm text-gray-500 mt-1">
                {autonomyEnabled
                  ? 'The Coordinator adds, changes and removes classes directly, without your approval.'
                  : 'Each class the Coordinator adds, changes or removes waits for your approval under Timetable → Pending Changes. Publishing is still done by the Coordinator.'
                }
              </p>
              {autonomyEnabled && settings?.autonomy_granted_at && (
                <p className="text-xs text-green-600 mt-1.5">
                  Enabled {formatDistanceToNow(new Date(settings.autonomy_granted_at), { addSuffix: true })}
                </p>
              )}
            </div>
          </div>

          {/* Toggle switch */}
          <button
            onClick={() => handleToggleAutonomy(!autonomyEnabled)}
            disabled={saving}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors flex-shrink-0 ml-4 ${
              autonomyEnabled ? 'bg-green-500' : 'bg-gray-300'
            } disabled:opacity-50`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
              autonomyEnabled ? 'translate-x-6' : 'translate-x-1'
            }`} />
          </button>
        </div>

        {/* Status banner */}
        <div className={`mt-4 rounded-lg px-4 py-3 text-sm ${
          autonomyEnabled
            ? 'bg-green-50 text-green-800 border border-green-200'
            : 'bg-yellow-50 text-yellow-800 border border-yellow-200'
        }`}>
          {autonomyEnabled ? (
            <div className="flex items-center">
              <ShieldCheck className="w-4 h-4 mr-2 flex-shrink-0" />
              <span>Autonomy is <strong>ON</strong>: Coordinator changes apply immediately</span>
            </div>
          ) : (
            <div className="flex items-center">
              <Shield className="w-4 h-4 mr-2 flex-shrink-0" />
              <span>Autonomy is <strong>OFF</strong>: you approve each timetable change</span>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-md">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <h3 className="text-base font-semibold text-gray-900">Enable Coordinator Autonomy?</h3>
              <button onClick={() => setShowConfirmModal(false)} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-start space-x-3 bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                <AlertTriangle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-yellow-800">
                  <p className="font-semibold mb-1">Please read before confirming</p>
                  <ul className="space-y-1 text-xs list-disc list-inside">
                    <li>The Coordinator&apos;s timetable changes will apply <strong>immediately</strong></li>
                    <li>You will <strong>not</strong> receive approval requests for changes</li>
                    <li>You will still be notified when a timetable is published</li>
                    <li>You can revoke this permission at any time</li>
                  </ul>
                </div>
              </div>

              <p className="text-sm text-gray-600">
                Are you sure you want to grant full autonomy to{' '}
                <strong>{coordinator?.title_prefix} {coordinator?.full_name || 'the Coordinator'}</strong>?
              </p>

              <div className="flex space-x-3 pb-2">
                <button
                  onClick={() => setShowConfirmModal(false)}
                  className="flex-1 btn-secondary"
                >
                  Cancel
                </button>
                <button
                  onClick={() => applyAutonomyChange(true)}
                  disabled={saving}
                  className="flex-1 btn-success disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Yes, Enable Autonomy'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default HODSettingsPage
