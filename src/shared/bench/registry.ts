const PREFIX = 'bench:'
const benches = new Set<() => void>()

export const benchKey = (place: string) => `${PREFIX}${place}`

/** Стенд сообщает, как вернуть его к началу. */
export const registerBench = (reset: () => void) => void benches.add(reset)

/** Сброс прогресса: открытые стенды начинаются заново, память остальных стирается. */
export function resetBenches() {
  for (const reset of benches) reset()
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key)
  } catch {
    // Память закрыта настройками браузера: стирать нечего.
  }
}
