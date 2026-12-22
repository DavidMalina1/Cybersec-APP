import { useState } from 'react'

/**
 * The text fields of a "controlled" form: their values live in React state, not in the page.
 *   const [form, set] = useFields({ name: '' })
 *   <input value={form.name} onChange={set('name')} />
 */
export function useFields<T extends Record<string, string>>(initial: T) {
  const [form, setForm] = useState(initial)
  const set = (field: keyof T) => (e: { target: { value: string } }) => setForm({ ...form, [field]: e.target.value })
  return [form, set] as const
}
