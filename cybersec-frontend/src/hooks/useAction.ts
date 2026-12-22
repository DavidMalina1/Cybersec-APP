import { useState } from 'react'

/**
 * Runs an action that changes data (save, delete, assign…): one at a time, so a double click
 * cannot repeat it, and with its error message ready to show.
 *   const { run, busy, error } = useAction()
 *   run(async () => { await api.clients.remove(id); reload() })
 */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError((err as Error).message) // the backend's message, e.g. "Another client already has this tax ID"
    } finally {
      setBusy(false)
    }
  }

  return { run, busy, error }
}
