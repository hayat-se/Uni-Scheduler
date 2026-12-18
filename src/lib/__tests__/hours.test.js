import { describe, expect, it } from 'vitest'
import { levelFor, slotHours, summarizeAttendance, thresholdProblem } from '../hours'

describe('missed hours', () => {
  it('uses the default levels 2 / 5 / 8', () => {
    expect([0, 1, 2, 4, 5, 7, 8, 20].map(h => levelFor(h))).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
  })

  it('uses the department levels and falls back for missing ones', () => {
    const config = { warning_threshold: 3, alert_threshold: 6, critical_threshold: 9 }
    expect([2, 3, 6, 9].map(h => levelFor(h, config))).toEqual([0, 1, 2, 3])
    expect(levelFor(8, { warning_threshold: 1, alert_threshold: null, critical_threshold: undefined })).toBe(3)
  })

  it('checks the threshold rule of the database', () => {
    expect(thresholdProblem({ warning_threshold: 2, alert_threshold: 5, critical_threshold: 8 })).toBeNull()
    expect(thresholdProblem({ warning_threshold: 3, alert_threshold: 3, critical_threshold: 3 })).toBeNull()
    expect(thresholdProblem({ warning_threshold: 0, alert_threshold: 5, critical_threshold: 8 })).toMatch(/at least 1/)
    expect(thresholdProblem({ warning_threshold: 5, alert_threshold: 3, critical_threshold: 8 })).toMatch(/warning ≤ alert ≤ critical/)
    expect(thresholdProblem({ warning_threshold: 1.5, alert_threshold: 3, critical_threshold: 8 })).toMatch(/whole numbers/)
  })

  it('weights classes by their length', () => {
    expect(slotHours({ start_slot: 3, end_slot: 5 })).toBe(3)
    expect(slotHours(null)).toBe(0)
  })

  it('sums attendance per teacher', () => {
    const slot = (start, end, teacher = 't1') => ({ start_slot: start, end_slot: end, teacher_id: teacher })
    const out = summarizeAttendance([
      { status: 'missed', date: '2026-12-01', slot: slot(1, 2) },
      { status: 'cancelled', date: '2026-12-05', slot: slot(4, 4) },
      { status: 'makeup', date: '2026-12-02', slot: slot(1, 3) },
      { status: 'conducted', date: '2026-12-03', slot: slot(1, 1) },
      { status: 'missed', date: '2026-12-04', slot: slot(1, 1, 't2') },
      { status: 'missed', date: '2026-12-09', slot: { start_slot: 1, end_slot: 1 } },
    ])
    expect(out.t1).toEqual({ owed: 3, missed: 2, cancelled: 1, madeUp: 3, conducted: 1, lastMissed: '2026-12-05' })
    expect(out.t2.owed).toBe(1)
    expect(Object.keys(out)).toEqual(['t1', 't2'])
  })
})
