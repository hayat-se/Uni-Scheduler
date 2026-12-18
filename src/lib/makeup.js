// Suggests times for a makeup class with the same rules as the database's
// makeup_clash(): a weekday, never the Jumma break, as long as the missed
// class, with the students (section or group), the teacher and a room all
// free, counting the weekly timetable and other makeup classes that day, and
// not on a day the teacher is on approved leave.
import { SLOTS } from './timetable'
import { addDays, daysBetween, weekdayOf } from './dates'

const overlaps = (a1, a2, b1, b2) => a1 <= b2 && b1 <= a2

// A makeup class counts while it is accepted, or proposed and not expired
export const isLiveMakeup = (m, now = new Date()) =>
  m.outcome !== 'not_held' && (m.teacher_response === 'accepted' ||
    (m.teacher_response === 'pending' && (!m.recommendation_expires_at || new Date(m.recommendation_expires_at) > now)))

/**
 * @param weekly   every class of the semester: { day, start_slot, end_slot, section_id, special_group_id, teacher_id, room_id }
 * @param makeups  live makeup classes: { id, new_slot_date, new_slot_start, new_slot_end, room_id, section_id, special_group_id, teacher_id }
 * @param leave    Set of dates the class's teacher is on approved leave
 */
export const makeupContext = ({ weekly, makeups, leave = new Set() }) => {
  const byDay = {}
  weekly.forEach(s => { (byDay[s.day] ||= []).push(s) })
  const byDate = {}
  makeups.forEach(m => { (byDate[m.new_slot_date] ||= []).push(m) })
  return { byDay, byDate, leave }
}

// The first problem with a makeup class at this time, or null
export const makeupClash = (ctx, target, { date, start, end, roomId = null, excludeId = null }) => {
  const day = weekdayOf(date)
  if (!day) return 'makeup classes run Monday to Friday'
  if (day === 'friday' && start <= 6 && end >= 5) return 'Friday S5–S6 is the Jumma break'
  if (start < 1 || end > SLOTS.length) return 'the class does not fit in the day'
  const sameStudents = (s) => s.section_id === target.section_id &&
    (!s.special_group_id || !target.special_group_id || s.special_group_id === target.special_group_id)
  for (const s of ctx.byDay[day] || []) {
    if (!overlaps(start, end, s.start_slot, s.end_slot)) continue
    if (sameStudents(s)) return 'the students have another class at that time'
    if (roomId && s.room_id === roomId) return 'the room is booked at that time'
    if (target.teacher_id && s.teacher_id === target.teacher_id) return 'the teacher teaches another class at that time'
  }
  for (const m of ctx.byDate[date] || []) {
    if (m.id === excludeId || !overlaps(start, end, m.new_slot_start, m.new_slot_end)) continue
    if (sameStudents(m)) return 'the students have another makeup class at that time'
    if (roomId && m.room_id === roomId) return 'the room is taken by another makeup class'
    if (target.teacher_id && m.teacher_id === target.teacher_id) return 'the teacher has another makeup class at that time'
  }
  if (ctx.leave.has(date)) return 'the teacher is on leave that day'
  return null
}

// Rooms a makeup class can use: labs for a lab, classrooms for theory
export const roomsFor = (target, rooms) => {
  if (target.course_type === 'lab') return rooms.filter(r => r.type === 'lab')
  const classrooms = rooms.filter(r => r.type === 'classroom')
  return classrooms.length ? classrooms : rooms
}

/**
 * The best free times from `from` to `to`, best first.
 * @param target       the missed class: { day, start_slot, end_slot, section_id, special_group_id, teacher_id, course_type, room_id }
 * @param unavailable  Set('monday-3') periods the teacher marked unavailable
 * @param preferred    [{ date, slot_number }] times the teacher asked for
 */
export const recommendMakeupTimes = ({ ctx, target, rooms, from, to, unavailable = new Set(), preferred = [], limit = 6 }) => {
  const length = target.end_slot - target.start_slot + 1
  const pool = roomsFor(target, rooms)
  // the class's usual room first
  pool.sort((a, b) => (b.id === target.room_id) - (a.id === target.room_id))
  const asked = new Set(preferred.map(p => `${p.date}-${p.slot_number}`))
  const options = []
  for (let date = from, i = 0; date <= to && i < 45; date = addDays(date, 1), i++) {
    const day = weekdayOf(date)
    if (!day) continue
    for (let start = 1; start + length - 1 <= SLOTS.length; start++) {
      const end = start + length - 1
      if (makeupClash(ctx, target, { date, start, end })) continue
      const room = pool.find(r => !makeupClash(ctx, target, { date, start, end, roomId: r.id }))
      if (!room) continue
      const notes = []
      let score = daysBetween(from, date) * 2
      if (asked.has(`${date}-${start}`)) { score -= 100; notes.push('The teacher asked for this time') }
      let blocked = 0
      for (let n = start; n <= end; n++) if (unavailable.has(`${day}-${n}`)) blocked++
      if (blocked) { score += 15 * blocked; notes.push('The teacher marked this time unavailable') }
      if (day === 'friday' && end >= 7) { score += 4; notes.push('Friday afternoon') }
      if (end === SLOTS.length) score += 2
      const nextToClass = (ctx.byDay[day] || []).some(s => s.section_id === target.section_id &&
        (s.end_slot === start - 1 || s.start_slot === end + 1))
      if (nextToClass) score -= 3
      options.push({ date, day, start_slot: start, end_slot: end, room, score, notes })
    }
  }
  options.sort((a, b) => a.score - b.score || a.date.localeCompare(b.date) || a.start_slot - b.start_slot)
  return options.slice(0, limit)
}
