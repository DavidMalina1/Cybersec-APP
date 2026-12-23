import { getCountries, getCountryCallingCode, getExampleNumber, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max' // the same rules as the backend
import examples from 'libphonenumber-js/mobile/examples'

// Phone numbers are stored in international format without spaces (E.164: +40722000111).
// These helpers turn them into a country + number for the form, and into readable text.

const names = new Intl.DisplayNames(['en'], { type: 'region' })

/** A country's flag, made from its two letters (Windows shows the letters instead). */
const flag = (code: string) => String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0)))

/** Every country with its dialing code, sorted by name; Romania is the default. */
export const COUNTRIES = getCountries()
  .map((code) => ({ code, name: names.of(code) ?? code, dial: `+${getCountryCallingCode(code)}`, flag: flag(code) }))
  .sort((a, b) => a.name.localeCompare(b.name))

export const DEFAULT_COUNTRY: CountryCode = 'RO'

/** A stored number split into the country and the national number, for editing. */
export function splitPhone(e164: string | null | undefined): { country: CountryCode; national: string } {
  const phone = e164 ? parsePhoneNumberFromString(e164) : undefined
  if (phone?.country) return { country: phone.country, national: phone.formatNational() }
  // An old number saved without its country code (e.g. 0722000111): keep it as it is to be corrected
  return { country: DEFAULT_COUNTRY, national: e164 ?? '' }
}

/** Checks the number typed for a country. `value` is what the API receives (E.164), or null if empty. */
export function checkPhone(country: CountryCode, national: string): { value: string | null; error: string | null } {
  if (!national.trim()) return { value: null, error: null }
  if (!/^[\d\s()+./-]+$/.test(national)) return { value: null, error: 'A phone number has only digits' }
  const phone = parsePhoneNumberFromString(national, country)
  if (!phone || !phone.isValid() || (phone.country && phone.country !== country && phone.countryCallingCode !== getCountryCallingCode(country))) {
    return { value: null, error: `Not a valid ${names.of(country)} number. Example: ${examplePhone(country)}` }
  }
  return { value: phone.number, error: null }
}

/** An example number in the country's own format, e.g. 0712 034 567 for Romania. */
export const examplePhone = (country: CountryCode) => getExampleNumber(country, examples)?.formatNational() ?? ''

/** A stored number as people read it: +40 722 000 111. `valid` is false for an old, unchecked value. */
export function formatPhone(e164: string | null | undefined): { text: string; valid: boolean } | null {
  if (!e164) return null
  const phone = parsePhoneNumberFromString(e164)
  return phone?.isValid() && e164.startsWith('+') ? { text: phone.formatInternational(), valid: true } : { text: e164, valid: false }
}
