import { useEffect, useState } from 'react'

const DRAFT_MAX_AGE = 7 * 24 * 60 * 60 * 1000

/**
 * Keeps an unfinished form draft in this browser only.
 * Callers must not include passwords, PINs, files, or other secrets in the value.
 */
export function usePersistentDraft<T>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key)
      if (!raw) return initialValue
      const saved = JSON.parse(raw) as { savedAt?: number; value?: T }
      if (!saved || typeof saved.savedAt !== 'number' || Date.now() - saved.savedAt > DRAFT_MAX_AGE) {
        window.localStorage.removeItem(key)
        return initialValue
      }
      return saved.value === undefined ? initialValue : saved.value
    } catch {
      return initialValue
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), value }))
    } catch {
      // Draft persistence is best-effort; form use must continue if storage is unavailable.
    }
  }, [key, value])

  return [value, setValue] as const
}
