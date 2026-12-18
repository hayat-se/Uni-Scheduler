import { useEffect, useState } from 'react'
import { Copy, X, AlertTriangle, ShieldCheck } from 'lucide-react'

const personName = (t) => (t ? `${t.title_prefix || ''} ${t.full_name}`.trim() : '')
const classes = (n) => `${n} class${n === 1 ? '' : 'es'}`

/**
 * Copies the selected section's timetable into another section of the semester.
 * `loadPlan(targetId)` checks every class (see lib/timetableCopy.js) and
 * `onConfirm(plan)` saves the classes that can be copied.
 */
const CopyTimetableModal = ({ sourceName, targets, needsApproval, loadPlan, onConfirm, onClose }) => {
  const [targetId, setTargetId] = useState('')
  const [plan, setPlan] = useState(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setPlan(null)
    setError(null)
    if (!targetId) return
    let cancelled = false
    setChecking(true)
    loadPlan(targetId)
      .then(p => { if (!cancelled) setPlan(p) })
      .catch(err => { if (!cancelled) setError(err.message || 'Could not check the classes') })
      .finally(() => { if (!cancelled) setChecking(false) })
    return () => { cancelled = true }
  }, [targetId])

  const confirm = async () => {
    setSaving(true)
    try {
      await onConfirm(plan)
    } catch (err) {
      setError(err.message || 'Could not copy the timetable')
    } finally {
      setSaving(false)
    }
  }

  const total = plan ? plan.planned.length + plan.skipped.length : 0
  const canCopy = plan && !plan.blocked && plan.planned.length > 0 && !saving
  const count = plan && !plan.blocked ? plan.planned.length : null
  const confirmLabel = count === null
    ? (needsApproval ? 'Send requests' : 'Copy classes')
    : count === 0
      ? 'Nothing to copy'
      : needsApproval ? `Send ${count} request${count === 1 ? '' : 's'}` : `Copy ${classes(count)}`

  return (
    <div className="fixed inset-0 bg-gray-600 bg-opacity-75 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <h3 className="text-base font-semibold text-gray-900">Copy Timetable</h3>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg" disabled={saving} aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 overflow-y-auto">
          <p className="text-sm text-gray-600">
            Copy {sourceName}&apos;s classes into another section of this semester. Each class keeps its day and time,
            the section&apos;s own teacher for the course teaches it, and the room changes if it is taken. Classes
            that would break a rule are left out.
          </p>

          <div>
            <label htmlFor="copy-target" className="block text-sm font-medium text-gray-700 mb-1.5">Copy to</label>
            <select id="copy-target" value={targetId} onChange={(e) => setTargetId(e.target.value)} className="input-field" disabled={saving}>
              <option value="">Select a section</option>
              {targets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          {checking && <p className="text-sm text-gray-500">Checking each class…</p>}

          {error && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2 text-sm">
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span>{error}</span>
            </div>
          )}

          {plan && (
            <>
              {plan.blocked ? (
                <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2 text-sm">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span>{plan.blocked}</span>
                </div>
              ) : (
                <>
                  {plan.existingCount > 0 && (
                    <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2 text-sm">
                      <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      <span>{plan.target.name} already has {classes(plan.existingCount)}. The copied classes are added to them, and any that clash are left out.</span>
                    </div>
                  )}
                  {needsApproval && (
                    <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 text-blue-800 rounded-lg px-3 py-2 text-sm">
                      <ShieldCheck className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      <span>HOD approval is on: each copied class is sent to the HOD as a request.</span>
                    </div>
                  )}

                  <p className="text-sm font-medium text-gray-900">
                    {plan.planned.length} of {classes(total)} can be copied to {plan.target.name}
                  </p>

                  {plan.planned.length > 0 && (
                    <ul className="text-sm divide-y divide-gray-100 border border-gray-200 rounded-lg" aria-label="Classes to copy">
                      {plan.planned.map((p, i) => (
                        <li key={i} className="px-3 py-2">
                          <span className="font-medium text-gray-900">{p.code}</span>
                          <span className="text-gray-600"> · {p.when} · {p.room.room_number}</span>
                          {p.roomChanged && <span className="ml-1 text-xs text-blue-700">(room changed)</span>}
                          {p.teacher && <span className="block text-xs text-gray-500">{personName(p.teacher)}</span>}
                        </li>
                      ))}
                    </ul>
                  )}

                  {plan.skipped.length > 0 && (
                    <div>
                      <p className="text-sm font-medium text-gray-900 mb-1">Left out ({plan.skipped.length})</p>
                      <ul className="text-sm divide-y divide-gray-100 border border-gray-200 rounded-lg" aria-label="Classes left out">
                        {plan.skipped.map((s, i) => (
                          <li key={i} className="px-3 py-2">
                            <span className="font-medium text-gray-900">{s.code}</span>
                            <span className="text-gray-600"> · {s.when}</span>
                            <span className="block text-xs text-gray-500">{s.reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <div className="px-5 py-4 border-t border-gray-200 flex gap-3">
          <button onClick={onClose} className="flex-1 btn-secondary" disabled={saving}>Cancel</button>
          <button
            onClick={confirm}
            disabled={!canCopy}
            className="flex-1 flex items-center justify-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm disabled:opacity-50"
          >
            <Copy className="w-4 h-4" />
            {saving ? (needsApproval ? 'Sending…' : 'Copying…') : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default CopyTimetableModal
