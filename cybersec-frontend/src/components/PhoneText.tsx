import { formatPhone } from '../lib/phone'

/** A stored phone number as people read it (+40 722 000 111); an old, invalid one is flagged. */
export function PhoneText({ phone, empty = '–' }: { phone: string | null | undefined; empty?: string }) {
  const p = formatPhone(phone)
  if (!p) return <>{empty}</>
  return p.valid ? <span style={{ whiteSpace: 'nowrap' }}>{p.text}</span>
    : <span className="badge badge-bad" title="Invalid number: use Edit to pick the country and correct it">! {p.text}</span>
}
