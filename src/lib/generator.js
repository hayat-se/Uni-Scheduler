// Talks to the timetable generator (ga-service/, a genetic algorithm) and checks
// what it returns against the same rules as the timetable editor, so a wrong
// answer from the service is never saved.
import { DAYS, dayLabel, slotRangeLabel } from './timetable'

export const GENERATOR_URL = (import.meta.env.VITE_GA_API_URL || '').replace(/\/+$/, '')

const lengthOf = (s) => s.end_slot - s.start_slot + 1
const overlaps = (a, b) => a.day === b.day && a.start_slot <= b.end_slot && b.start_slot <= a.end_slot
const personName = (t) => (t ? `${t.title_prefix || ''} ${t.full_name}`.trim() : '')
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

// Session lengths a course needs each week: a lab is one 3-slot session,
// a 3-credit theory course a 2-slot and a 1-slot session on different days
export const sessionLengths = (course) => {
  if (!course) return []
  if (course.course_type === 'lab') return [3]
  return { 1: [1], 2: [2], 3: [1, 2] }[course.credit_hours] || []
}

/**
 * Body of POST /generate.
 * @param section        { id, name }
 * @param assignments    the section's course assignments (with `courses`, `users`, `group`)
 * @param rooms          the department's active rooms
 * @param semesterSlots  every class of the semester, each with `teacher_id`; the other
 *                       sections' classes stay where they are
 * @param unavailable    { teacherId: Set('monday-3', ...) } from teacher availability
 */
export const buildGeneratorRequest = ({ section, assignments, rooms, semesterSlots, unavailable = {}, options = {} }) => ({
  section_id: section.id,
  section_name: section.name || '',
  assignments: assignments.filter(a => a.courses).map(a => ({
    id: a.id,
    course_code: a.courses.short_code || '',
    course_type: a.courses.course_type,
    credit_hours: a.courses.credit_hours,
    teacher_id: a.teacher_id || null,
    teacher_name: personName(a.users),
    group_id: a.special_group_id || null,
    group_name: a.group?.name || '',
    size: a.group?.student_count || null,
  })),
  rooms: rooms.map(r => ({ id: r.id, name: r.room_number || '', type: r.type, capacity: r.capacity || 0 })),
  busy: semesterSlots
    .filter(s => s.section_id !== section.id)
    .map(s => ({
      day: s.day, start_slot: s.start_slot, end_slot: s.end_slot,
      teacher_id: s.teacher_id || null, room_id: s.room_id || null,
    })),
  unavailable: Object.entries(unavailable).flatMap(([teacherId, keys]) => [...keys].map(key => {
    const [day, slot] = key.split('-')
    return { teacher_id: teacherId, day, slot: Number(slot) }
  })),
  options,
})

/**
 * Every rule a generated timetable must meet. Returns the problems found (none: safe to save).
 * @param slots  [{ course_assignment_id, day, start_slot, end_slot, room_id, slot_type }]
 */
export const checkGeneratedSlots = ({ slots, sectionId, assignments, rooms, semesterSlots }) => {
  const problems = []
  const byId = Object.fromEntries(assignments.map(a => [a.id, a]))
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]))
  const others = semesterSlots.filter(s => s.section_id !== sectionId)
  const when = (s) => `${dayLabel(s.day)} ${slotRangeLabel(s.start_slot, s.end_slot)}`
  const valid = []

  for (const s of slots) {
    const a = byId[s.course_assignment_id]
    if (!a?.courses) { problems.push('The result has a class that is not a course of this section'); continue }
    const code = a.courses.short_code
    if (!DAYS.includes(s.day) || !(s.start_slot >= 1 && s.end_slot <= 9 && s.end_slot >= s.start_slot)) {
      problems.push(`${code} has an invalid time`); continue
    }
    valid.push(s)
    if (s.day === 'friday' && s.start_slot <= 6 && s.end_slot >= 5) problems.push(`${code} falls in the Friday Jumma break`)
    const room = roomById[s.room_id]
    if (!room) problems.push(`${code} is in a room that is not available`)
    else if (a.courses.course_type === 'lab' && room.type !== 'lab') problems.push(`${code} is not in a lab room`)

    const teacherClash = a.teacher_id && others.find(o => o.teacher_id === a.teacher_id && overlaps(o, s))
    if (teacherClash) {
      problems.push(`${personName(a.users) || 'The teacher'} already teaches ${teacherClash.section_name || 'another section'} on ${when(s)}`)
    }
    const roomClash = s.room_id && others.find(o => o.room_id === s.room_id && overlaps(o, s))
    if (roomClash) problems.push(`Room ${room?.room_number || ''} is booked by ${roomClash.section_name || 'another section'} on ${when(s)}`)
  }

  valid.forEach((s, i) => {
    const a = byId[s.course_assignment_id]
    valid.slice(i + 1).forEach(t => {
      if (!overlaps(s, t)) return
      const b = byId[t.course_assignment_id]
      const parallelGroups = a.special_group_id && b.special_group_id && a.special_group_id !== b.special_group_id
      if (!parallelGroups) problems.push(`${a.courses.short_code} and ${b.courses.short_code} overlap on ${when(s)}`)
      if (a.teacher_id && a.teacher_id === b.teacher_id) {
        problems.push(`${personName(a.users) || 'A teacher'} has two classes on ${when(s)}`)
      }
      if (s.room_id && s.room_id === t.room_id) problems.push(`Two classes share a room on ${when(s)}`)
    })
  })

  for (const a of assignments) {
    if (!a.courses) continue
    const mine = valid.filter(s => s.course_assignment_id === a.id)
    const lengths = mine.map(lengthOf).sort((x, y) => x - y).join()
    if (lengths !== sessionLengths(a.courses).join()) problems.push(`${a.courses.short_code} is not placed with the right number of slots`)
    if (new Set(mine.map(s => s.day)).size !== mine.length) problems.push(`Both sessions of ${a.courses.short_code} are on the same day`)
  }
  return [...new Set(problems)]
}

// fetch with a time limit; `signal` lets the caller cancel
const fetchWithTimeout = async (url, options, ms) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  const cancel = () => controller.abort()
  options.signal?.addEventListener('abort', cancel)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } catch (err) {
    if (options.signal?.aborted) throw err
    if (controller.signal.aborted) throw new Error('The timetable generator took too long to answer. Please try again.')
    throw new Error('Could not reach the timetable generator. Check your connection and try again.')
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', cancel)
  }
}

// The free hosting plan puts the service to sleep when it is idle; the first
// request wakes it, which can take up to a minute.
export const wakeGenerator = async ({ url = GENERATOR_URL, timeoutMs = 75000, signal } = {}) => {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      const res = await fetchWithTimeout(`${url}/health`, { signal }, 20000)
      if (res.ok) return
    } catch (err) {
      if (signal?.aborted) throw err
    }
    if (Date.now() > deadline) throw new Error('The timetable generator is not responding. Try again in a minute.')
    await sleep(3000)
  }
}

export const runGenerator = async (body, { url = GENERATOR_URL, timeoutMs = 90000, signal } = {}) => {
  const res = await fetchWithTimeout(`${url}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }, timeoutMs)
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(typeof data?.detail === 'string' ? data.detail : `The timetable generator returned an error (${res.status})`)
  }
  if (!Array.isArray(data?.slots)) throw new Error('The timetable generator returned an unexpected answer')
  return data
}
