// Figures for the statistics panel of the Coordinator timetable.
import { DAYS, SLOTS } from './timetable'

// Bookable slots per room each week: 5 days x 9 slots, minus the Friday Jumma break (S5-S6)
export const BOOKABLE_SLOTS_PER_ROOM = DAYS.length * SLOTS.length - 2

const lengthOf = (slot) => slot.end_slot - slot.start_slot + 1

// Contact hours a course needs each week: a lab is one 3-slot session,
// theory needs one slot per credit hour
export const requiredHours = (course) => {
  if (!course) return 0
  return course.course_type === 'lab' ? 3 : course.credit_hours || 0
}

/**
 * @param sectionSlots  classes of the selected section
 * @param assignments   the section's course assignments (with `courses` and `users`)
 * @param semesterSlots every class of the semester, each with `teacher_id`
 * @param rooms         the department's active rooms
 * @param conflicts     { slotId: [messages] } from the conflict check
 */
export const computeSectionStats = ({ sectionSlots, assignments, semesterSlots, rooms, conflicts }) => {
  const scheduledHours = sectionSlots.reduce((n, s) => n + lengthOf(s), 0)

  // Only count conflicts of classes that are still in the timetable
  const conflictLists = sectionSlots.map(s => conflicts[s.id] || [])
  const conflictCount = conflictLists.reduce((n, list) => n + list.length, 0)
  const classesWithConflicts = conflictLists.filter(list => list.length > 0).length

  // Course assignments that do not have all their hours placed yet
  const placed = {}
  sectionSlots.forEach(s => { placed[s.course_assignment_id] = (placed[s.course_assignment_id] || 0) + lengthOf(s) })
  const unscheduled = assignments
    .map(a => ({ assignment: a, required: requiredHours(a.courses), placed: placed[a.id] || 0 }))
    .filter(x => x.placed < x.required)

  // Share of the department's room slots used across the whole semester
  const roomIds = new Set(rooms.map(r => r.id))
  const usedRoomSlots = semesterSlots
    .filter(s => roomIds.has(s.room_id))
    .reduce((n, s) => n + lengthOf(s), 0)
  const capacity = rooms.length * BOOKABLE_SLOTS_PER_ROOM
  const roomUtilisation = capacity ? usedRoomSlots / capacity : 0

  // Weekly load of this section's teachers, counting all their sections this semester
  const teacherIds = [...new Set(assignments.map(a => a.teacher_id).filter(Boolean))]
  const loads = teacherIds.map(teacherId => {
    const hoursPerWeek = semesterSlots
      .filter(s => s.teacher_id === teacherId)
      .reduce((n, s) => n + lengthOf(s), 0)
    return {
      teacherId,
      teacher: assignments.find(a => a.teacher_id === teacherId)?.users || null,
      hoursPerWeek,
      hoursPerDay: hoursPerWeek / DAYS.length,
    }
  })
  const avgDailyLoad = loads.length ? loads.reduce((n, l) => n + l.hoursPerDay, 0) / loads.length : 0

  return {
    scheduledHours,
    classCount: sectionSlots.length,
    conflictCount,
    classesWithConflicts,
    unscheduled,
    assignmentCount: assignments.length,
    usedRoomSlots,
    capacity,
    roomUtilisation,
    loads,
    avgDailyLoad,
  }
}
