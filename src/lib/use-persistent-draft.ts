import { useCallback, useEffect, useRef, useState } from 'react'

const DRAFT_MAX_AGE = 7 * 24 * 60 * 60 * 1000

/**
 * Keeps an unfinished form draft in this browser only.
 * Callers must not include passwords, PINs, files, or other secrets in the value.
 */
export function usePersistentDraft<T>(key: string, initialValue: T, sanitizeForStorage: (value: T) => T = value => value) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key)
      if (!raw) return initialValue
      const saved = JSON.parse(raw) as { savedAt?: number; value?: T }
      if (!saved || typeof saved.savedAt !== 'number' || Date.now() - saved.savedAt > DRAFT_MAX_AGE) {
        window.localStorage.removeItem(key)
        return initialValue
      }
      return saved.value === undefined ? initialValue : sanitizeForStorage(saved.value)
    } catch {
      return initialValue
    }
  })
  const valueRef = useRef(value)

  useEffect(() => {
    valueRef.current = value
    try {
      window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), value: sanitizeForStorage(value) }))
    } catch {
      // Draft persistence is best-effort; form use must continue if storage is unavailable.
    }
  }, [key, value])

  const persistNow = useCallback(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), value: sanitizeForStorage(valueRef.current) }))
    } catch {
      // Keep the form usable when browser storage is unavailable or full.
    }
  }, [key, sanitizeForStorage])

  useEffect(() => {
    const handlePageHide = () => persistNow()
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') persistNow()
    }
    window.addEventListener('pagehide', handlePageHide)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('pagehide', handlePageHide)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [persistNow])

  const updateValue = useCallback((next: T | ((current: T) => T)) => {
    const resolved = typeof next === 'function'
      ? (next as (current: T) => T)(valueRef.current)
      : next
    valueRef.current = resolved
    setValue(resolved)
    try {
      window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), value: sanitizeForStorage(resolved) }))
    } catch {
      // The in-memory form remains usable if persistence is unavailable.
    }
  }, [key, sanitizeForStorage])

  return [value, updateValue] as const
}
