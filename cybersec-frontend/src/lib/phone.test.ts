import { describe, expect, it } from 'vitest'
import { checkPhone, COUNTRIES, formatPhone, splitPhone } from './phone'

describe('phone numbers', () => {
  it('lists every country with its dialing code', () => {
    expect(COUNTRIES.find((c) => c.code === 'RO')).toMatchObject({ name: 'Romania', dial: '+40' })
    expect(COUNTRIES.length).toBeGreaterThan(200)
  })

  it('turns a Romanian number, typed in any style, into +40…', () => {
    expect(checkPhone('RO', '0722 000 111')).toEqual({ value: '+40722000111', error: null })
    expect(checkPhone('RO', '722-000-111').value).toBe('+40722000111')
    expect(checkPhone('DE', '030 901820').value).toBe('+4930901820')
  })

  it('refuses a number that is too short or has letters, and leaves an empty one out', () => {
    expect(checkPhone('RO', '0722 000').error).toMatch(/Not a valid Romania number/)
    expect(checkPhone('RO', 'sdfds').error).toBe('A phone number has only digits')
    expect(checkPhone('RO', '0722000111😀').error).toBe('A phone number has only digits')
    expect(checkPhone('RO', '0722 000 111 #123').error).toBe('A phone number has only digits')
    expect(checkPhone('RO', '0200000000').error).toMatch(/Not a valid Romania number/) // right length, unused prefix
    expect(checkPhone('RO', '  ')).toEqual({ value: null, error: null })
  })

  it('splits a stored number back into country + number, and formats it', () => {
    expect(splitPhone('+40722000111')).toEqual({ country: 'RO', national: '0722 000 111' })
    expect(splitPhone(null)).toEqual({ country: 'RO', national: '' })
    expect(formatPhone('+40722000111')).toEqual({ text: '+40 722 000 111', valid: true })
    expect(formatPhone('0314151')).toEqual({ text: '0314151', valid: false })
  })
})
