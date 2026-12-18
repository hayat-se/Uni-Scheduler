// Missed hours: classes marked missed (no-show) or cancelled (approved leave)
// that have not been made up yet. Same rules as the database's
// teacher_outstanding_hours() and refresh_missed_hours_level().
export const DEFAULT_THRESHOLDS = { warning_threshold: 2, alert_threshold: 5, critical_threshold: 8 }

export const LEVELS = [
  { level: 0, label: 'On track', className: 'badge-success' },
  { level: 1, label: 'Warning', className: 'badge-warning' },
  { level: 2, label: 'Alert', className: 'badge bg-orange-100 text-orange-800' },
  { level: 3, label: 'Critical', className: 'badge-danger' },
]

export const OWED = ['missed', 'cancelled']

export const slotHours = (slot) => (slot ? slot.end_slot - slot.start_slot + 1 : 0)

const thresholds = (config) => ({
  warning_threshold: config?.warning_threshold ?? DEFAULT_THRESHOLDS.warning_threshold,
  alert_threshold: config?.alert_threshold ?? DEFAULT_THRESHOLDS.alert_threshold,
  critical_threshold: config?.critical_threshold ?? DEFAULT_THRESHOLDS.critical_threshold,
})

export const levelFor = (hours, config) => {
  const t = thresholds(config)
  if (hours >= t.critical_threshold) return 3
  if (hours >= t.alert_threshold) return 2
  if (hours >= t.warning_threshold) return 1
  return 0
}

// Same rule as the database: 1 <= warning <= alert <= critical
export const thresholdProblem = ({ warning_threshold: w, alert_threshold: a, critical_threshold: c }) => {
  if (![w, a, c].every(n => Number.isInteger(n))) return 'Enter whole numbers of hours'
  if (w < 1) return 'The warning level must be at least 1 hour'
  if (!(w <= a && a <= c)) return 'Use warning ≤ alert ≤ critical'
  return null
}

/**
 * Per-teacher totals.
 * @param rows  attendance rows [{ status, date, slot: { start_slot, end_slot, teacher_id } }]
 * @returns { [teacherId]: { owed, missed, cancelled, madeUp, conducted, lastMissed } }
 */
export const summarizeAttendance = (rows) => {
  const out = {}
  for (const r of rows) {
    const teacherId = r.slot?.teacher_id
    if (!teacherId) continue
    const t = out[teacherId] || (out[teacherId] = { owed: 0, missed: 0, cancelled: 0, madeUp: 0, conducted: 0, lastMissed: null })
    const h = slotHours(r.slot)
    if (r.status === 'missed') t.missed += h
    if (r.status === 'cancelled') t.cancelled += h
    if (r.status === 'makeup') t.madeUp += h
    if (r.status === 'conducted') t.conducted += h
    if (OWED.includes(r.status)) {
      t.owed += h
      if (!t.lastMissed || r.date > t.lastMissed) t.lastMissed = r.date
    }
  }
  return out
}
