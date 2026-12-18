import { describe, expect, it } from 'vitest'
import { isLiveMakeup, makeupClash, makeupContext, recommendMakeupTimes, roomsFor } from '../makeup'

const rooms = [
  { id: 'r1', type: 'classroom' },
  { id: 'r2', type: 'classroom' },
  { id: 'l1', type: 'lab' },
]
// The missed class: a 2-slot theory class of section s1, teacher t1, usually in r1
const target = { day: 'monday', start_slot: 1, end_slot: 2, section_id: 's1', special_group_id: null, teacher_id: 't1', course_type: 'theory', room_id: 'r1' }
const weekly = [
  { day: 'monday', start_slot: 1, end_slot: 2, section_id: 's1', teacher_id: 't1', room_id: 'r1' },
  { day: 'tuesday', start_slot: 3, end_slot: 4, section_id: 's1', special_group_id: 'gA', teacher_id: 't2', room_id: 'r2' },
  { day: 'wednesday', start_slot: 1, end_slot: 3, section_id: 's2', teacher_id: 't1', room_id: 'l1' },
]
const makeups = [
  { id: 'm1', new_slot_date: '2026-12-24', new_slot_start: 1, new_slot_end: 2, room_id: 'r2', section_id: 's1', teacher_id: 't9' },
]
const ctx = makeupContext({ weekly, makeups, leave: new Set(['2026-12-25']) })
const at = (date, start, end, extra = {}) => makeupClash(ctx, target, { date, start, end, ...extra })

describe('makeupClash', () => {
  it('keeps to weekdays, the day and the Jumma break', () => {
    expect(at('2026-12-19', 1, 2)).toMatch(/Monday to Friday/)
    expect(at('2026-12-18', 4, 5)).toMatch(/Jumma/)
    expect(at('2026-12-21', 9, 10)).toMatch(/does not fit/)
  })

  it('checks the students, the room and the teacher against the weekly timetable', () => {
    expect(at('2026-12-21', 2, 3)).toMatch(/students have another class/)
    // a group's class blocks a whole-section makeup: the group's students are in the section
    expect(at('2026-12-22', 4, 5)).toMatch(/students have another class/)
    expect(at('2026-12-23', 2, 3)).toMatch(/teacher teaches another class/)
    expect(at('2026-12-23', 3, 4, { roomId: 'l1' })).toMatch(/room is booked/)
  })

  it('lets another group of the section meet at the same time', () => {
    const groupB = { ...target, special_group_id: 'gB', teacher_id: 't5' }
    expect(makeupClash(ctx, groupB, { date: '2026-12-22', start: 3, end: 4 })).toBeNull()
    expect(makeupClash(ctx, groupB, { date: '2026-12-22', start: 3, end: 4, roomId: 'r2' })).toMatch(/room is booked/)
  })

  it('checks other makeup classes that day and skips the one being moved', () => {
    expect(at('2026-12-24', 2, 3)).toMatch(/another makeup class/)
    expect(at('2026-12-24', 2, 3, { excludeId: 'm1' })).toBeNull()
  })

  it('refuses days the teacher is on leave', () => {
    expect(at('2026-12-25', 1, 2)).toMatch(/on leave/)
    expect(at('2026-12-22', 6, 7)).toBeNull()
  })
})

describe('makeup helpers', () => {
  it('counts accepted and unexpired proposed makeups', () => {
    const now = new Date('2026-12-18T10:00:00Z')
    expect(isLiveMakeup({ teacher_response: 'accepted' }, now)).toBe(true)
    expect(isLiveMakeup({ teacher_response: 'pending', recommendation_expires_at: '2026-12-19T00:00:00Z' }, now)).toBe(true)
    expect(isLiveMakeup({ teacher_response: 'pending', recommendation_expires_at: '2026-12-18T09:00:00Z' }, now)).toBe(false)
    expect(isLiveMakeup({ teacher_response: 'declined' }, now)).toBe(false)
    expect(isLiveMakeup({ teacher_response: 'accepted', outcome: 'not_held' }, now)).toBe(false)
  })

  it('offers labs for a lab and classrooms for theory', () => {
    expect(roomsFor({ course_type: 'lab' }, rooms).map(r => r.id)).toEqual(['l1'])
    expect(roomsFor(target, rooms).map(r => r.id)).toEqual(['r1', 'r2'])
    expect(roomsFor(target, [{ id: 'x', type: 'lab' }]).map(r => r.id)).toEqual(['x'])
  })
})

describe('recommendMakeupTimes', () => {
  const run = (extra = {}) => recommendMakeupTimes({ ctx, target, rooms: [...rooms], from: '2026-12-21', to: '2026-12-25', limit: 50, ...extra })

  it('only suggests free weekday times of the right length, best first', () => {
    const options = run()
    expect(options.length).toBeGreaterThan(0)
    for (const o of options) {
      expect(o.end_slot - o.start_slot).toBe(1)
      expect(o.date >= '2026-12-21' && o.date <= '2026-12-24').toBe(true)
      expect(makeupClash(ctx, target, { date: o.date, start: o.start_slot, end: o.end_slot, roomId: o.room.id })).toBeNull()
    }
    const scores = options.map(o => o.score)
    expect([...scores].sort((a, b) => a - b)).toEqual(scores)
  })

  it('puts the time the teacher asked for first', () => {
    const [first] = run({ preferred: [{ date: '2026-12-23', slot_number: 5 }] })
    expect(first).toMatchObject({ date: '2026-12-23', start_slot: 5 })
    expect(first.notes).toContain('The teacher asked for this time')
  })

  it('ranks the teacher’s unavailable periods lower and prefers the usual room', () => {
    const options = run({ unavailable: new Set(['monday-3', 'monday-4']), limit: 3 })
    expect(options.some(o => o.date === '2026-12-21' && o.start_slot === 3)).toBe(false)
    expect(options[0].room.id).toBe('r1')
  })
})
