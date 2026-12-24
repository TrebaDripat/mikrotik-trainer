import { create } from 'zustand'
import type { ProgramId } from './data/types'

/**
 * Что открыто, найдено и отмечено. Посреди списка уходят в терминал или в другую вкладку и возвращаются,
 * поэтому это живёт вне компонентов. В память браузера не попадает.
 */
interface NotesState {
  /** Что ищут в командах. */
  query: string
  program: 'all' | ProgramId
  commandId: string | null
  /** Что вставили в «Что значит эта ошибка». */
  error: string
  symptomId: string | null
  pairId: string | null
  checklistId: string
  /** Отмеченные пункты: «new-server/3». */
  ticked: Record<string, boolean>
  /** Своё вместо примера: служба - nginx. Одно на все карточки, чтобы не вписывать каждый раз. */
  own: Record<string, string>
  /** Считалки: права числом и пять полей cron. */
  mode: number
  folder: boolean
  cron: string[]
  /** Что только что копировали: кнопка с этой строкой отвечает «Скопировано». */
  copied: { text: string; ok: boolean } | null
}

export const useNotes = create<NotesState>()(() => ({
  query: '',
  program: 'all',
  commandId: null,
  error: '',
  symptomId: null,
  pairId: null,
  checklistId: 'new-server',
  ticked: {},
  own: {},
  mode: 0o640,
  folder: false,
  cron: ['0', '3', '*', '*', '*'],
  copied: null,
}))

export const patchNotes = (patch: Partial<NotesState>) => useNotes.setState(patch)

/** Встроенный браузер внутри программы закрывает navigator.clipboard, но выделенный текст копировать разрешает. */
function copyOldWay(text: string): boolean {
  const before = document.activeElement
  const area = document.createElement('textarea')
  area.value = text
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
  document.body.append(area)
  // Одного select мало: не всякий браузер переносит вместе с выделением и курсор, а копируется то, где он стоит.
  area.focus({ preventScroll: true })
  area.select()
  const ok = document.execCommand?.('copy') ?? false
  area.remove()
  // Копировали клавишей Enter из поиска: курсор должен там и остаться.
  if (before instanceof HTMLElement) before.focus({ preventScroll: true })
  return ok
}

let timer: ReturnType<typeof setTimeout> | undefined

export async function copyText(text: string) {
  clearTimeout(timer)
  let ok = true
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Не вышло и по-старому - кнопка скажет об этом, а строку можно выделить мышкой.
    ok = copyOldWay(text)
  }
  patchNotes({ copied: { text, ok } })
  // Отказ держим дольше: за это время строку успевают выделить мышкой.
  timer = setTimeout(() => patchNotes({ copied: null }), ok ? 1800 : 10_000)
}
