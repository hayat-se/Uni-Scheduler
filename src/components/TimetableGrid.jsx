import { DAYS, SLOTS, isJummaSlot } from '../lib/timetable'

// Read-only weekly grid. `slots` need day, start_slot and end_slot;
// `renderSlot(slot)` returns the cell content and `colorFor(slot)` its classes.
const TimetableGrid = ({ slots, renderSlot, colorFor }) => {
  const slotAt = (day, n) => slots.find(s => s.day === day && n >= s.start_slot && n <= s.end_slot)

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse">
          <thead>
            <tr className="bg-gray-50">
              <th className="px-3 py-3 text-left text-xs font-semibold text-gray-500 uppercase border-b border-r border-gray-200 w-24">
                Day
              </th>
              {SLOTS.map(slot => (
                <th key={slot.n} className="px-2 py-3 text-center text-xs font-semibold text-gray-500 border-b border-r border-gray-200 min-w-[90px]">
                  <div>S{slot.n}</div>
                  <div className="font-normal text-gray-400">{slot.label}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DAYS.map(day => (
              <tr key={day} className="border-b border-gray-100">
                <td className="px-3 py-2 text-xs font-semibold text-gray-700 border-r border-gray-200 bg-gray-50">
                  {day.slice(0, 3).toUpperCase()}
                </td>
                {SLOTS.map(({ n }) => {
                  if (isJummaSlot(day, n)) {
                    return n === 5 ? (
                      <td key={n} colSpan={2} className="px-2 py-2 text-center border-r border-gray-200 bg-green-50">
                        <span className="text-xs text-green-700 font-medium">Jumma Break</span>
                      </td>
                    ) : null
                  }
                  const s = slotAt(day, n)
                  if (!s) return <td key={n} className="px-2 py-2 border-r border-gray-200 h-16" />
                  if (s.start_slot !== n) return null
                  return (
                    <td key={n} colSpan={s.end_slot - s.start_slot + 1} className="px-1 py-1 border-r border-gray-200">
                      <div className={`rounded-lg border p-1.5 text-xs ${colorFor(s)}`}>{renderSlot(s)}</div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default TimetableGrid
