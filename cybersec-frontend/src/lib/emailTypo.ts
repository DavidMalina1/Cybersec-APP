// Typos in well-known email domains. "gmaio.com" really exists and receives mail, so the backend's
// domain check accepts it; the form can only ask "Did you mean gmail.com?".

const PROVIDERS = ['gmail.com', 'yahoo.com', 'yahoo.ro', 'outlook.com', 'hotmail.com', 'icloud.com']
// Real services whose names are one letter away from the ones above
const LOOKALIKES = ['mail.com', 'email.com', 'ymail.com', 'cloud.com']

/** One letter added, missing or wrong, or two neighbours swapped ("gmial"). */
function isOneTypoAway(a: string, b: string): boolean {
  // Skip what is the same at the start and at the end; a single typo leaves almost nothing in between
  while (a && a[0] === b[0]) [a, b] = [a.slice(1), b.slice(1)]
  while (a && a.at(-1) === b.at(-1)) [a, b] = [a.slice(0, -1), b.slice(0, -1)]
  const swapped = a.length === 2 && a === b[1] + b[0]
  return swapped || Math.max(a.length, b.length) === 1
}

/** "ana@gmaio.com" → "ana@gmail.com"; null when the address looks fine. */
export function suggestEmail(email: string): string | null {
  const [name, domain, ...rest] = email.trim().toLowerCase().split('@')
  if (!name || !domain || rest.length || PROVIDERS.includes(domain) || LOOKALIKES.includes(domain)) return null
  const provider = PROVIDERS.find((p) => isOneTypoAway(domain, p))
  return provider ? `${name}@${provider}` : null
}
