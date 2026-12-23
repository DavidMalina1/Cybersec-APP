import { suggestEmail } from '../lib/emailTypo'

// A required email field. A likely typo ("gmaio.com") gets a warning with a one-click correction;
// it does not block saving, because the typed domain may be the right one.

interface Props {
  value: string
  placeholder: string
  onChange: (email: string) => void
}

export function EmailInput({ value, placeholder, onChange }: Props) {
  const suggestion = suggestEmail(value)
  return (
    <>
      <input type="email" aria-label="Email" value={value} required maxLength={100} placeholder={placeholder}
             onChange={(e) => onChange(e.target.value)} />
      <div role="status">
        {suggestion && (
          <div className="email-hint">
            Did you mean <strong>{suggestion}</strong>?{' '}
            <button type="button" className="btn btn-sm" onClick={() => onChange(suggestion)}>Correct it</button>
          </div>
        )}
      </div>
    </>
  )
}
