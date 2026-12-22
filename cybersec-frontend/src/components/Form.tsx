import type { ReactNode } from 'react'
import { useAction } from '../hooks/useAction'
import { ErrorMessage } from './ui'

interface Props {
  onSubmit: () => Promise<void>
  onCancel: () => void
  submitLabel?: string
  busyLabel?: string
  loadError?: string | null // e.g. the options of a menu could not be loaded
  children: ReactNode
}

/** The frame of every form in a window: error message, fields, Cancel and Save. */
export function Form({ onSubmit, onCancel, submitLabel = 'Save', busyLabel = 'Saving…', loadError, children }: Props) {
  const { run, busy, error } = useAction()
  const message = error ?? loadError

  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault() // stops the page reload, which is a <form>'s default behavior
      run(onSubmit)
    }}>
      {message && <div className="full"><ErrorMessage message={message} /></div>}
      {children}
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? busyLabel : submitLabel}</button>
      </div>
    </form>
  )
}
