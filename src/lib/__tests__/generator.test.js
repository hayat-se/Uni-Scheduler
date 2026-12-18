import { describe, expect, it } from 'vitest'
import { buildGeneratorRequest, checkGeneratedSlots, sessionLengths } from '../generator'

const rooms = [
  { id: 'r1', room_number: 'C-1', type: 'classroom', capacity: 50 },
  { id: 'r2', room_number: 'C-2', type: 'classroom', capacity: 50 },
  { id: 'l1', room_number: 'Lab-1', type: 'lab', capacity: 30 },
  { id: 'l2', room_number: 'Lab-2', type: 'lab', capacity: 30 },
]
const theory3 = { id: 'a1', teacher_id: 't1', users: { title_prefix: 'Dr.', full_name: 'Ali' }, courses: { short_code: 'CS101', course_type: 'theory', credit_hours: 3 } }
const lab = { id: 'a2', teacher_id: 't2', users: { full_name: 'Sara' }, courses: { short_code: 'CS101L', course_type: 'lab', credit_hours: 1 } }
const assignments = [theory3, lab]
const good = [
  { course_assignment_id: 'a1', day: 'monday', start_slot: 1, end_slot: 2, room_id: 'r1' },
  { course_assignment_id: 'a1', day: 'wednesday', start_slot: 1, end_slot: 1, room_id: 'r1' },
  { course_assignment_id: 'a2', day: 'tuesday', start_slot: 3, end_slot: 5, room_id: 'l1' },
]
const check = (slots, extra = {}) => checkGeneratedSlots({ slots, sectionId: 's1', assignments, rooms, semesterSlots: [], ...extra })
const replace = (i, change) => good.map((s, j) => (j === i ? { ...s, ...change } : s))

describe('sessionLengths', () => {
  it('follows the credit-hour rules', () => {
    expect(sessionLengths({ course_type: 'lab', credit_hours: 1 })).toEqual([3])
    expect(sessionLengths({ course_type: 'theory', credit_hours: 1 })).toEqual([1])
    expect(sessionLengths({ course_type: 'theory', credit_hours: 2 })).toEqual([2])
    expect(sessionLengths({ course_type: 'theory', credit_hours: 3 })).toEqual([1, 2])
    expect(sessionLengths(null)).toEqual([])
  })
})

describe('buildGeneratorRequest', () => {
  it('sends the section, its courses, the other sections as busy times and unavailability', () => {
    const body = buildGeneratorRequest({
      section: { id: 's1', name: 'BSCS-3A' },
      assignments: [...assignments, { id: 'gone', courses: null },
        { id: 'a3', teacher_id: 't3', special_group_id: 'g1', group: { name: 'Repeaters', student_count: 12 }, courses: { short_code: 'MT', course_type: 'theory', credit_hours: 2 } }],
      rooms,
      semesterSlots: [
        { section_id: 's1', day: 'monday', start_slot: 1, end_slot: 1, teacher_id: 't1', room_id: 'r1' },
        { section_id: 's2', day: 'friday', start_slot: 1, end_slot: 2, teacher_id: 't1', room_id: 'r2' },
      ],
      unavailable: { t1: new Set(['monday-3', 'friday-9']) },
      options: { time_limit: 10 },
    })
    expect(body.section_id).toBe('s1')
    expect(body.assignments.map(a => a.id)).toEqual(['a1', 'a2', 'a3'])
    expect(body.assignments[0]).toMatchObject({ course_code: 'CS101', teacher_name: 'Dr. Ali', group_id: null })
    expect(body.assignments[2]).toMatchObject({ group_id: 'g1', group_name: 'Repeaters', size: 12 })
    expect(body.busy).toEqual([{ day: 'friday', start_slot: 1, end_slot: 2, teacher_id: 't1', room_id: 'r2' }])
    expect(body.unavailable).toEqual([
      { teacher_id: 't1', day: 'monday', slot: 3 },
      { teacher_id: 't1', day: 'friday', slot: 9 },
    ])
    expect(body.rooms[2]).toEqual({ id: 'l1', name: 'Lab-1', type: 'lab', capacity: 30 })
    expect(body.options).toEqual({ time_limit: 10 })
  })
})

describe('checkGeneratedSlots', () => {
  it('accepts a correct timetable', () => {
    expect(check(good)).toEqual([])
  })

  it('ignores the section’s own old classes', () => {
    expect(check(good, { semesterSlots: [{ section_id: 's1', teacher_id: 't1', day: 'monday', start_slot: 1, end_slot: 2, room_id: 'r1' }] })).toEqual([])
  })

  it('rejects classes in the Jumma break, outside the day or in the wrong room', () => {
    expect(check(replace(2, { day: 'friday', start_slot: 4, end_slot: 6 })).join()).toMatch(/Jumma/)
    expect(check(replace(1, { start_slot: 9, end_slot: 10 })).join()).toMatch(/invalid time/)
    expect(check(replace(2, { room_id: 'r2' })).join()).toMatch(/not in a lab room/)
    expect(check(replace(0, { room_id: 'nope' })).join()).toMatch(/room that is not available/)
  })

  it('finds clashes with other sections', () => {
    const teacherBusy = [{ section_id: 's2', section_name: 'BSCS-2B', teacher_id: 't1', day: 'monday', start_slot: 2, end_slot: 2, room_id: 'r2' }]
    expect(check(good, { semesterSlots: teacherBusy }).join()).toMatch(/Dr. Ali already teaches BSCS-2B on Monday/)
    const roomBusy = [{ section_id: 's3', section_name: 'BSE-1A', teacher_id: 'tx', day: 'tuesday', start_slot: 5, end_slot: 6, room_id: 'l1' }]
    expect(check(good, { semesterSlots: roomBusy }).join()).toMatch(/Room Lab-1 is booked by BSE-1A/)
  })

  it('finds clashes inside the section and wrong session patterns', () => {
    expect(check(replace(2, { day: 'monday', start_slot: 2, end_slot: 4 })).join()).toMatch(/CS101 and CS101L overlap/)
    expect(check(replace(1, { day: 'monday', start_slot: 4, end_slot: 4 })).join()).toMatch(/same day/)
    expect(check(good.slice(1)).join()).toMatch(/CS101 is not placed with the right number of slots/)
    expect(check([...good, { course_assignment_id: 'zz', day: 'monday', start_slot: 5, end_slot: 5, room_id: 'r1' }]).join()).toMatch(/not a course of this section/)
  })

  it('lets two groups of a section have classes at the same time', () => {
    const groupA = { id: 'g1', teacher_id: 't3', special_group_id: 'A', users: { full_name: 'Zia' }, courses: { short_code: 'DBL', course_type: 'lab', credit_hours: 1 } }
    const groupB = { id: 'g2', teacher_id: 't4', special_group_id: 'B', users: { full_name: 'Nida' }, courses: { short_code: 'OSL', course_type: 'lab', credit_hours: 1 } }
    const slots = [
      { course_assignment_id: 'g1', day: 'thursday', start_slot: 1, end_slot: 3, room_id: 'l1' },
      { course_assignment_id: 'g2', day: 'thursday', start_slot: 1, end_slot: 3, room_id: 'l2' },
    ]
    const run = (list) => checkGeneratedSlots({ slots, sectionId: 's1', assignments: list, rooms, semesterSlots: [] })
    expect(run([groupA, groupB])).toEqual([])
    expect(run([groupA, { ...groupB, teacher_id: 't3' }]).join()).toMatch(/Zia has two classes/)
    expect(run([groupA, { ...groupB, special_group_id: null }]).join()).toMatch(/DBL and OSL overlap/)
  })
})
