import { describe, expect, it } from 'vitest'
import { describeDeadline, duration } from './deadline'

const NOW = Date.parse('2026-12-04T12:00:00Z')
const at = (hoursFromNow: number) => new Date(NOW + hoursFromNow * 3600_000).toISOString()

describe('duration', () => {
  it('uses minutes, then hours, then days', () => {
    expect(duration(10_000)).toBe('1 min')
    expect(duration(45 * 60_000)).toBe('45 min')
    expect(duration(5 * 3600_000)).toBe('5 h')
    expect(duration(47 * 3600_000)).toBe('47 h')
    expect(duration(-3 * 24 * 3600_000)).toBe('3 days')
  })
})

describe('describeDeadline', () => {
  it('red once the deadline has passed', () => {
    expect(describeDeadline(at(-72), 'open', NOW)).toEqual({ label: 'overdue by 3 days', tone: 'bad' })
  })
  it('orange with less than 24 hours left', () => {
    expect(describeDeadline(at(5), 'in progress', NOW)).toEqual({ label: 'due in 5 h', tone: 'warn' })
  })
  it('neutral with more time', () => {
    expect(describeDeadline(at(72), 'open', NOW)).toEqual({ label: 'due in 3 days', tone: 'neutral' })
  })
  it('nothing for a resolved incident', () => {
    expect(describeDeadline(at(-72), 'resolved', NOW)).toBeNull()
  })
})
