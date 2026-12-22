import { useCallback, useEffect, useState } from 'react'

/**
 * A generic hook for loading data from the backend.
 *
 * It takes a function that makes the request (e.g. () => api.clients.list(q)), or null when there is
 * nothing to load (e.g. a report the user may not see), and a
 * list of dependencies: when a dependency changes (e.g. the search text), the request runs again.
 *
 * It returns:
 *   data     – the result (null until the response arrives)
 *   loading  – true while waiting for the response
 *   error    – the error message, if the request failed
 *   reload() – loads the data again (after you create, update or delete something)
 */
export function useApi<T>(fetcher: (() => Promise<T>) | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0) // goes up on every reload()

  useEffect(() => {
    // `ignore` avoids a classic problem: if the user types quickly in a search box,
    // an old response can arrive after a newer one. Outdated responses are ignored.
    if (!fetcher) return
    let ignore = false
    setLoading(true)
    setError(null)
    fetcher()
      .then((result) => { if (!ignore) setData(result) })
      .catch((err: Error) => { if (!ignore) setError(err.message) })
      .finally(() => { if (!ignore) setLoading(false) })
    return () => { ignore = true } // the "cleanup" function, run before the next request
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return fetcher ? { data, loading, error, reload } : { data: null, loading: false, error: null, reload }
}

/** The current time, refreshed every minute: for "due in 5 h" labels that must not go stale. */
export function useNow(everyMs = 60_000): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}

/** Delays a value (e.g. the search text) so we don't send a request on every keystroke. */
export function useDebounce<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}
