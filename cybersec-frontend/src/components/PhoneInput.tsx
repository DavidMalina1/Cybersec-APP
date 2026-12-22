import type { CountryCode } from 'libphonenumber-js'
import { COUNTRIES, examplePhone } from '../lib/phone'

// A phone number field: the country (with its dialing code) from a menu, then the number itself.

interface Props {
  country: CountryCode
  national: string
  error: string | null
  onChange: (country: CountryCode, national: string) => void
}

export function PhoneInput({ country, national, error, onChange }: Props) {
  return (
    <>
      <div style={{ display: 'flex', gap: 6 }}>
        <select aria-label="Country" value={country} style={{ width: 150, flex: 'none' }}
                onChange={(e) => onChange(e.target.value as CountryCode, national)}>
          {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.flag} {c.name} {c.dial}</option>)}
        </select>
        <input type="tel" inputMode="tel" aria-label="Phone number" value={national} maxLength={20}
               placeholder={examplePhone(country)} aria-invalid={!!error}
               style={{ flex: 1, ...(error && { borderColor: 'var(--bad)' }) }}
               onChange={(e) => onChange(country, e.target.value)} />
      </div>
      {error && <div style={{ color: 'var(--bad)', fontSize: '0.8rem', marginTop: 4 }}>{error}</div>}
    </>
  )
}
