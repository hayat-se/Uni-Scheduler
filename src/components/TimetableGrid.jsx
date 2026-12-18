import { DAYS, SLOTS, isJummaSlot, layoutDay } from '../lib/timetable'

// Read-only weekly grid. `slots` need day, start_slot and end_slot;
// `renderSlot(slot)` returns the cell content and `colorFor(slot)` its classes.
// Classes that overlap (two groups of a section at the same time) share a cell.
const TimetableGrid = ({ slots, renderSlot, colorFor }) => (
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
          {DAYS.map(day => {
            const blocks = layoutDay(slots.filter(s => s.day === day))
            const jummaFree = day !== 'friday' || !blocks.some(b => b.start <= 6 && b.end >= 5)
            const cells = []
            for (let n = 1; n <= SLOTS.length; n++) {
              const block = blocks.find(b => b.start === n)
              if (block) {
                cells.push(
                  <td key={n} colSpan={block.end - block.start + 1} className="px-1 py-1 border-r border-gray-200 align-top">
                    <div className="flex flex-col gap-1">
                      {block.items.map((s, i) => (
                        <div key={s.id || i} className={`rounded-lg border p-1.5 text-xs ${colorFor(s)}`}>{renderSlot(s)}</div>
                      ))}
                    </div>
                  </td>
                )
                n = block.end
              } else if (isJummaSlot(day, n) && jummaFree) {
                if (n === 5) {
                  cells.push(
                    <td key={n} colSpan={2} className="px-2 py-2 text-center border-r border-gray-200 bg-green-50">
                      <span className="text-xs text-green-700 font-medium">Jumma Break</span>
                    </td>
                  )
                }
              } else {
                cells.push(<td key={n} className="px-2 py-2 border-r border-gray-200 h-16" />)
              }
            }
            return (
              <tr key={day} className="border-b border-gray-100">
                <td className="px-3 py-2 text-xs font-semibold text-gray-700 border-r border-gray-200 bg-gray-50">
                  {day.slice(0, 3).toUpperCase()}
                </td>
                {cells}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  </div>
)

export default TimetableGrid
