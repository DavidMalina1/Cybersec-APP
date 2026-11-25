// Short notifications ("Client added"), available on every page.
// We use React Context: a "channel" through which a value reaches every component
// inside <ToastProvider>, without passing it by hand from parent to child.

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

const ToastContext = createContext<(message: string) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const show = useCallback((msg: string) => {
    setMessage(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(null), 2800) // disappears after ~3 seconds
  }, [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      {message && <div className="toast" role="status">{message}</div>}
    </ToastContext.Provider>
  )
}

/** In any component: const toast = useToast(); toast('Saved'). */
export const useToast = () => useContext(ToastContext)
