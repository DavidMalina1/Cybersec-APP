import { describe, expect, it } from 'vitest'
import { suggestEmail } from './emailTypo'

describe('email typos', () => {
  it.each([
    ['ana@gmaio.com', 'ana@gmail.com'], // wrong letter
    ['ana@gmai.com', 'ana@gmail.com'], // missing letter
    ['ana@gmaill.com', 'ana@gmail.com'], // extra letter
    ['ana@gmial.com', 'ana@gmail.com'], // swapped letters
    ['ana@gmail.con', 'ana@gmail.com'],
    [' Ana@Yaho.ro ', 'ana@yahoo.ro'],
    ['ana@outlok.com', 'ana@outlook.com'],
  ])('%s → %s', (typed, meant) => expect(suggestEmail(typed)).toBe(meant))

  it('stays silent for correct, company and real lookalike domains', () => {
    for (const email of ['ana@gmail.com', 'ana@yahoo.ro', 'office@company.ro', 'ana@mail.com', 'ana@ymail.com']) {
      expect(suggestEmail(email)).toBeNull()
    }
  })

  it('stays silent while the address is incomplete', () => {
    for (const email of ['', 'ana', 'ana@', '@gmaio.com', 'a@b@gmaio.com', 'ana@g']) expect(suggestEmail(email)).toBeNull()
  })
})
