import { AlertTriangle, CheckCircle } from 'lucide-react'

const personName = (t) => (t ? `${t.title_prefix || ''} ${t.full_name}`.trim() : 'Teacher')
const plural = (n, word, many = `${word}es`) => `${n} ${n === 1 ? word : many}`

const Tile = ({ label, value, title, children }) => (
  <div className="bg-white rounded-xl border border-gray-200 shadow-sm px-4 py-3" title={title}>
    <p className="text-xs font-medium text-gray-500">{label}</p>
    <p className="mt-1 text-xl font-semibold text-gray-900">{value}</p>
    <div className="mt-1 text-xs text-gray-500">{children}</div>
  </div>
)

// A status line always pairs its colour with an icon and words
const Status = ({ ok, children }) => (
  <span className="flex items-start gap-1">
    {ok
      ? <CheckCircle className="w-3.5 h-3.5 mt-px flex-shrink-0 text-green-600" aria-hidden="true" />
      : <AlertTriangle className="w-3.5 h-3.5 mt-px flex-shrink-0 text-amber-600" aria-hidden="true" />}
    <span>{children}</span>
  </span>
)

// Key figures for the selected section's timetable (see lib/timetableStats.js)
const TimetableStats = ({ stats }) => {
  if (!stats) return null
  const {
    scheduledHours, classCount, conflictCount, classesWithConflicts, unscheduled, assignmentCount,
    usedRoomSlots, capacity, roomUtilisation, loads, avgDailyLoad,
  } = stats

  const unscheduledLines = unscheduled.map(u =>
    `${u.assignment.courses?.short_code || 'Course'}: ${u.placed} of ${u.required} h placed`)
  const first = unscheduled[0]
  const utilisation = Math.round(roomUtilisation * 100)

  return (
    <section aria-label="Timetable statistics" className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
      <Tile label="Scheduled hours" value={`${scheduledHours} h`}>
        per week, in {plural(classCount, 'class')}
      </Tile>

      <Tile label="Conflicts" value={conflictCount}>
        {conflictCount
          ? <Status ok={false}>in {plural(classesWithConflicts, 'class')}</Status>
          : <Status ok>No clashes</Status>}
      </Tile>

      <Tile label="Unscheduled courses" value={`${unscheduled.length} of ${assignmentCount}`} title={unscheduledLines.join('\n')}>
        {first
          ? (
            <Status ok={false}>
              {first.assignment.courses?.short_code}: {first.placed} of {first.required} h placed
              {unscheduled.length > 1 ? `, +${unscheduled.length - 1} more` : ''}
            </Status>
          )
          : <Status ok>All courses placed</Status>}
      </Tile>

      <Tile
        label="Teacher load"
        value={`${avgDailyLoad.toFixed(1)} h/day`}
        title={loads.map(l => `${personName(l.teacher)}: ${l.hoursPerWeek} h/week (${l.hoursPerDay.toFixed(1)} h/day)`).join('\n')}
      >
        average of {plural(loads.length, 'teacher', 'teachers')}, all their sections
      </Tile>

      <Tile label="Room utilisation" value={`${utilisation}%`}>
        <div
          className="h-1.5 rounded-full bg-blue-100 overflow-hidden"
          role="meter"
          aria-label="Room utilisation this semester"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={utilisation}
        >
          <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.min(utilisation, 100)}%` }} />
        </div>
        <p className="mt-1">{usedRoomSlots} of {capacity} room slots this semester</p>
      </Tile>
    </section>
  )
}

export default TimetableStats
