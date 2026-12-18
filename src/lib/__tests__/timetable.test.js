import { describe, expect, it } from 'vitest'
import { buildColorMap, isJummaSlot, layoutDay, slotRangeLabel } from '../timetable'
import { requiredHours, BOOKABLE_SLOTS_PER_ROOM } from '../timetableStats'
import { slotTypeFor } from '../timetableCopy'

const cls = (id, start, end) => ({ id, start_slot: start, end_slot: end })

describe('timetable helpers', () => {
  it('labels slot ranges', () => {
    expect(slotRangeLabel(1, 1)).toBe('8:30–9:25')
    expect(slotRangeLabel(3, 5)).toBe('10:30–1:25')
  })

  it('knows the Friday Jumma break', () => {
    expect(isJummaSlot('friday', 5)).toBe(true)
    expect(isJummaSlot('friday', 6)).toBe(true)
    expect(isJummaSlot('friday', 7)).toBe(false)
    expect(isJummaSlot('monday', 5)).toBe(false)
  })

  it('gives each course one colour', () => {
    const map = buildColorMap(['CS1', 'CS2', 'CS1', null])
    expect(Object.keys(map)).toEqual(['CS1', 'CS2'])
    expect(map.CS1).not.toBe(map.CS2)
  })

  it('puts separate classes in separate blocks', () => {
    expect(layoutDay([])).toEqual([])
    const blocks = layoutDay([cls('b', 4, 5), cls('a', 1, 2)])
    expect(blocks.map(b => [b.start, b.end, b.items.map(i => i.id)])).toEqual([[1, 2, ['a']], [4, 5, ['b']]])
  })

  it('joins parallel group classes into one block', () => {
    // group A lab 1-3, group B theory 2, then a class 3-4 that touches the lab
    const blocks = layoutDay([cls('c', 3, 4), cls('a', 1, 3), cls('b', 2, 2), cls('d', 6, 6)])
    expect(blocks).toHaveLength(2)
    expect(blocks[0]).toMatchObject({ start: 1, end: 4 })
    expect(blocks[0].items.map(i => i.id)).toEqual(['a', 'b', 'c'])
    expect(blocks[1]).toMatchObject({ start: 6, end: 6 })
  })

  it('counts weekly hours and slot types', () => {
    expect(BOOKABLE_SLOTS_PER_ROOM).toBe(43)
    expect(requiredHours({ course_type: 'lab', credit_hours: 1 })).toBe(3)
    expect(requiredHours({ course_type: 'theory', credit_hours: 2 })).toBe(2)
    expect(requiredHours(null)).toBe(0)
    expect(slotTypeFor({ course_type: 'lab', credit_hours: 1 })).toBe('lab')
    expect(slotTypeFor({ course_type: 'theory', credit_hours: 3 })).toBe('theory_3ch')
    expect(slotTypeFor({ course_type: 'theory', credit_hours: 4 })).toBeNull()
  })
})
