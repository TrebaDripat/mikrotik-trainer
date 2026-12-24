import { useState } from 'react'

/** Память до закрытия вкладки: переживает «Назад» и обновление страницы, но не засоряет сохранение приложения. */
export function readSession<T>(key: string, fallback: T): T {
  try {
    const text = sessionStorage.getItem(key)
    return text === null ? fallback : (JSON.parse(text) as T)
  } catch {
    return fallback
  }
}

export function writeSession(key: string, value: unknown) {
  try {
    if (value === undefined) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Память закрыта настройками браузера: всё работает, просто не запоминается.
  }
}

/** useState, который помнит значение до закрытия вкладки. */
export function useSessionState<T>(key: string, initial: () => T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => readSession(key, initial()))
  return [
    value,
    (next) => {
      setValue(next)
      writeSession(key, next)
    },
  ]
}
