// Plans copying one section's timetable into another section of the same semester.
// Each class keeps its day and time and is taught by the target section's teacher
// for the same course. The room is kept when it is free; otherwise another free
// room of the same type is used. A class that would break a rule is left out,
// with the reason, so the copied timetable is clash-free.
import { DAYS, dayLabel, slotRangeLabel } from './timetable'

const overlaps = (a, b) => a.day === b.day && a.start_slot <= b.end_slot && b.start_slot <= a.end_slot
const lengthOf = (s) => s.end_slot - s.start_slot + 1
const isJummaBreak = (s) => s.day === 'friday' && s.start_slot <= 6 && s.end_slot >= 5
const personName = (t) => (t ? `${t.title_prefix || ''} ${t.full_name}`.trim() : 'The teacher')
const groupKey = (a) => (a?.special_group_id ? (a.group?.name || '').trim().toLowerCase() || a.special_group_id : null)

// The target's assignment of the same course for the same audience: the whole
// section, or the group with the same name (groups belong to one section)
const matchAssignment = (source, targetAssignments) => {
  const sourceAssignment = source.course_assignment
  const candidates = targetAssignments.filter(a => a.course_id === sourceAssignment?.course_id)
  const key = groupKey(sourceAssignment)
  return candidates.find(a => groupKey(a) === key) ||
    (candidates.length === 1 && !!candidates[0].special_group_id === !!sourceAssignment?.special_group_id ? candidates[0] : null)
}

// Two classes of a section clash unless both belong to groups, and different ones
const sameStudents = (groupId, slot) => !(groupId && slot.special_group_id && slot.special_group_id !== groupId)

export const slotTypeFor = (course) => {
  if (course?.course_type === 'lab') return 'lab'
  return { 1: 'theory_1ch', 2: 'theory_2ch', 3: 'theory_3ch' }[course?.credit_hours] || null
}

// The credit-hour pattern rules, for one more session of a course in the target section
const patternProblem = (course, session, otherSessions) => {
  const len = lengthOf(session)
  if (course.course_type === 'lab') {
    return len === 3 ? null : 'a lab must be 3 consecutive slots'
  }
  if (course.credit_hours === 2) {
    if (len !== 2) return 'a 2-credit course must be 2 consecutive slots'
    return otherSessions.length ? 'the course is already placed in this section' : null
  }
  if (course.credit_hours === 3) {
    if (len !== 1 && len !== 2) return 'a 3-credit course is split into 1 slot and 2 slots'
    if (otherSessions.length === 0) return null
    if (otherSessions.length >= 2) return 'the course is already placed in this section'
    const other = otherSessions[0]
    if (other.day === session.day) return 'the two sessions of a 3-credit course must be on different days'
    const pair = [len, lengthOf(other)].sort()
    return pair[0] === 1 && pair[1] === 2 ? null : 'a 3-credit course is split into 1 slot and 2 slots'
  }
  return null
}

/**
 * @param sourceSlots        classes of the section being copied (with `course_assignment.course_id`,
 *                           and `special_group_id` and `group` for a group's class)
 * @param targetSectionId    section receiving the copy
 * @param targetSectionName  its name, for messages
 * @param targetAssignments  the target's course assignments (with `courses` and `users`)
 * @param semesterSlots      every class of the semester with `teacher_id` and `section_name`,
 *                           including the target's own classes and classes waiting for approval
 * @param rooms              the department's active rooms
 * @returns {{ planned: Array, skipped: Array }}
 */
export const planTimetableCopy = ({
  sourceSlots, targetSectionId, targetSectionName, targetAssignments, semesterSlots, rooms,
}) => {
  const taken = semesterSlots.map(s => ({ ...s }))
  const planned = []
  const skipped = []
  const ordered = [...sourceSlots].sort((a, b) =>
    DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start_slot - b.start_slot)

  for (const source of ordered) {
    const code = source.course_assignment?.course?.short_code || 'Class'
    const when = `${dayLabel(source.day)} ${slotRangeLabel(source.start_slot, source.end_slot)}`
    const leaveOut = (reason) => skipped.push({ source, code, when, reason })

    const assignment = matchAssignment(source, targetAssignments)
    if (!assignment?.courses) {
      const audience = source.course_assignment?.group ? ` for ${source.course_assignment.group.name}` : ''
      leaveOut(`${code}${audience} is not assigned to a teacher in ${targetSectionName}`)
      continue
    }
    const course = assignment.courses

    if (isJummaBreak(source)) { leaveOut('it falls in the Friday Jumma break'); continue }

    const groupId = assignment.special_group_id || null
    if (taken.some(s => s.section_id === targetSectionId && overlaps(s, source) && sameStudents(groupId, s))) {
      leaveOut(`${targetSectionName} already has a class at that time`); continue
    }

    const busyTeacher = assignment.teacher_id &&
      taken.find(s => s.teacher_id === assignment.teacher_id && overlaps(s, source))
    if (busyTeacher) {
      leaveOut(`${personName(assignment.users)} is teaching ${busyTeacher.section_name || 'another section'} at that time`)
      continue
    }

    const otherSessions = taken.filter(s => s.section_id === targetSectionId && s.course_assignment_id === assignment.id)
    const problem = patternProblem(course, source, otherSessions)
    if (problem) { leaveOut(problem); continue }

    // Keep the room if it suits the course and is free, otherwise take another free one
    const sourceRoom = rooms.find(r => r.id === source.room_id)
    const roomType = course.course_type === 'lab' ? 'lab' : (sourceRoom?.type || 'classroom')
    const isFree = (room) => !taken.some(s => s.room_id === room.id && overlaps(s, source))
    const room = sourceRoom && sourceRoom.type === roomType && isFree(sourceRoom)
      ? sourceRoom
      : rooms.find(r => r.type === roomType && isFree(r))
    if (!room) { leaveOut(`no free ${roomType === 'lab' ? 'lab' : 'classroom'} at that time`); continue }

    const values = {
      section_id: targetSectionId,
      day: source.day,
      start_slot: source.start_slot,
      end_slot: source.end_slot,
      room_id: room.id,
      course_assignment_id: assignment.id,
      slot_type: slotTypeFor(course),
      is_published: false,
    }
    planned.push({ values, code, when, room, roomChanged: room.id !== source.room_id, teacher: assignment.users })
    taken.push({
      ...values,
      id: `planned-${planned.length}`,
      teacher_id: assignment.teacher_id,
      special_group_id: groupId,
      section_name: targetSectionName,
    })
  }

  return { planned, skipped }
}
