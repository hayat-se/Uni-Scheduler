// Ready-to-paste messages for a class's Microsoft Teams channel (LVE-3).
import { slotRangeLabel } from './timetable'
import { formatDate } from './dates'

const classLine = (c) => `Class: ${c.section}${c.group ? ` (${c.group})` : ''}`

export const makeupAnnouncement = (c) => [
  `📢 Makeup class: ${c.code} – ${c.courseName}`,
  classLine(c),
  `When: ${formatDate(c.date)}, ${slotRangeLabel(c.startSlot, c.endSlot)}`,
  `Room: ${c.room}`,
  `Teacher: ${c.teacher}`,
  c.missedDate ? `This replaces the class of ${formatDate(c.missedDate)}.` : null,
  'Please be on time.',
].filter(Boolean).join('\n')

export const cancellationAnnouncement = (c) => [
  `📢 Class cancelled: ${c.code} – ${c.courseName}`,
  classLine(c),
  `When: ${formatDate(c.date)}, ${slotRangeLabel(c.startSlot, c.endSlot)}`,
  `Teacher: ${c.teacher}`,
  'A makeup class will be announced here.',
].join('\n')

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}
