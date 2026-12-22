import { createContext, useContext } from 'react'

export const ToastContext = createContext<(message: string) => void>(() => {})

/** In any component: const toast = useToast(); toast('Saved'). */
export const useToast = () => useContext(ToastContext)
