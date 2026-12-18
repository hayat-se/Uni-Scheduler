import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, todayIso, weekdayOf } from '../dates'

describe('dates', () => {
  it('uses the Pakistan time zone for today', () => {
    // 20:00 UTC is already 01:00 the next day in Karachi (UTC+5)
    expect(todayIso(new Date('2026-12-17T20:00:00Z'))).toBe('2026-12-18')
    expect(todayIso(new Date('2026-12-18T18:59:00Z'))).toBe('2026-12-18')
    expect(todayIso(new Date('2026-12-18T19:00:00Z'))).toBe('2026-12-19')
  })

  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('counts days between dates', () => {
    expect(daysBetween('2026-12-18', '2027-01-01')).toBe(14)
    expect(daysBetween('2026-12-18', '2026-12-18')).toBe(0)
    expect(daysBetween('2026-12-18', '2026-12-11')).toBe(-7)
  })

  it('names weekdays and returns null at the weekend', () => {
    expect(weekdayOf('2026-12-18')).toBe('friday')
    expect(weekdayOf('2026-12-21')).toBe('monday')
    expect(weekdayOf('2026-12-19')).toBeNull()
    expect(weekdayOf('2026-12-20')).toBeNull()
    expect(weekdayOf('')).toBeNull()
  })
})
