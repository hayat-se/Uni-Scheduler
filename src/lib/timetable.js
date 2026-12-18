// Shared timetable constants and helpers used by every timetable view.

export const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']

export const SLOTS = [
  { n: 1, label: '8:30–9:25' },
  { n: 2, label: '9:30–10:25' },
  { n: 3, label: '10:30–11:25' },
  { n: 4, label: '11:30–12:25' },
  { n: 5, label: '12:30–1:25' },
  { n: 6, label: '1:30–2:25' },
  { n: 7, label: '2:30–3:25' },
  { n: 8, label: '3:30–4:25' },
  { n: 9, label: '4:30–5:25' },
]

export const COURSE_COLORS = [
  'bg-blue-100 text-blue-800 border-blue-200',
  'bg-purple-100 text-purple-800 border-purple-200',
  'bg-green-100 text-green-800 border-green-200',
  'bg-orange-100 text-orange-800 border-orange-200',
  'bg-pink-100 text-pink-800 border-pink-200',
  'bg-teal-100 text-teal-800 border-teal-200',
  'bg-yellow-100 text-yellow-800 border-yellow-200',
  'bg-red-100 text-red-800 border-red-200',
]

// Friday slots 5–6 (12:30–2:30) are the Jumma break
export const isJummaSlot = (day, slotNum) => day === 'friday' && (slotNum === 5 || slotNum === 6)

export const dayLabel = (day) => day.charAt(0).toUpperCase() + day.slice(1)

// "10:30–11:25" for one slot, "10:30–12:25" for a range
export const slotRangeLabel = (start, end) => {
  const from = SLOTS[start - 1]?.label.split('–')[0] ?? `S${start}`
  const to = SLOTS[end - 1]?.label.split('–')[1] ?? `S${end}`
  return `${from}–${to}`
}

// Same colour for the same course code everywhere on one grid
export const buildColorMap = (codes) => {
  const map = {}
  ;[...new Set(codes.filter(Boolean))].forEach((c, i) => { map[c] = COURSE_COLORS[i % COURSE_COLORS.length] })
  return map
}

// Splits one day's classes into blocks of overlapping classes. Classes of two
// groups of a section can run at the same time, so a block may hold several
// classes; a grid draws each block in one cell that spans the whole block.
// Returns [{ start, end, items }] sorted by start slot.
export const layoutDay = (slots) => {
  const sorted = [...slots].sort((a, b) => a.start_slot - b.start_slot || a.end_slot - b.end_slot)
  const blocks = []
  for (const s of sorted) {
    const last = blocks[blocks.length - 1]
    if (last && s.start_slot <= last.end) {
      last.items.push(s)
      last.end = Math.max(last.end, s.end_slot)
    } else {
      blocks.push({ start: s.start_slot, end: s.end_slot, items: [s] })
    }
  }
  return blocks
}
