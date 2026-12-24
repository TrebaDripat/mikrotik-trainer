import type { Move } from '../engine/driver'
import { dialogDef, findMenuItem, inVersion, visibleTabs, windowDef, wizardDef } from '../engine/lookup'
import { parseTarget } from '../engine/targets'
import type { FieldDef, Snapshot } from '../engine/types'

/** Что показывает бирка: вокруг чего рамка и какие слова на ленте. */
export interface Aim {
  /** Адрес элемента (data-wb). */
  address: string
  say: string
  /** Значение, как его видно на экране: подпись варианта, а не его id. */
  value?: string
  /** Перетаскивание: адрес строки, выше которой надо встать. Бирка тогда висит у неё. */
  above?: string
}

/** Описание поля и то, что в нём сейчас стоит. */
function fieldAt(target: string, s: Snapshot): { field: FieldDef; now: unknown; label: (value: string) => string } | null {
  const t = parseTarget(target)
  if ((t.type !== 'dialog' && t.type !== 'wizard') || t.part !== 'field') return null
  const draft = s.windows.find((w) => w.key === `${t.type}:${t.defId}`)?.draft ?? {}
  const fields = t.type === 'dialog' ? dialogDef(t.defId).tabs.flatMap((tab) => tab.fields ?? []) : wizardDef(t.defId).pages.map((page) => page.field)
  const field = fields.find((item) => item.key === t.id && inVersion(item, s.version))
  if (!field) return null
  const options = 'options' in field ? (Array.isArray(field.options) ? field.options : (field.options?.(s, draft) ?? [])) : []
  return { field, now: draft[t.id], label: (value) => options.find((option) => option.value === value)?.label ?? value }
}

/** Поле со стрелками (Tagged, Servers): по одной строке на значение, поэтому ведём от строки к строке. */
function aimAtList(target: string, wanted: string[], s: Snapshot, onScreen: (address: string) => boolean): Aim {
  const known = fieldAt(target, s)
  const now = Array.isArray(known?.now) ? (known.now as string[]) : []
  const missing = wanted.find((value) => !now.includes(value))
  if (missing === undefined) {
    const extra = `${target}/less:${now.findIndex((value, i) => !wanted.includes(value) || now.indexOf(value) !== i)}`
    return { address: onScreen(extra) ? extra : target, say: 'Убери лишнюю строку' }
  }
  const wrong = now.findIndex((value) => !wanted.includes(value))
  const item = `${target}/item:${wrong < 0 ? now.length : wrong}`
  const value = known?.label(missing) ?? missing
  const say = known?.field.kind === 'multi' && known.field.options ? 'Выбери' : 'Впиши'
  const option = `${item}/opt:${missing}`
  if (onScreen(option)) return { address: option, say, value }
  if (onScreen(item)) return { address: item, say, value }
  const more = `${target}/more`
  return onScreen(more) ? { address: more, say: 'Добавь строку' } : { address: target, say, value }
}

/** onScreen - есть ли элемент с таким адресом: раскрыт ли список, на какой вариант уже можно показать. */
export function aimAt({ target, action }: Move, s: Snapshot, onScreen: (address: string) => boolean): Aim {
  if (action.do === 'click') return { address: target, say: 'Нажми сюда' }
  if (action.do === 'dblclick') return { address: target, say: 'Дважды щёлкни' }
  if (action.do === 'look') return { address: target, say: 'Посмотри сюда' }
  if (action.do === 'drag') return { address: target, say: 'Перетащи выше этой строки', above: `${target.slice(0, target.lastIndexOf('/row:'))}/row:${action.before}` }
  if (action.do === 'multi') return aimAtList(target, action.values, s, onScreen)
  const label = (value: string) => fieldAt(target, s)?.label(value) ?? value
  if (action.do === 'check') {
    const say = action.value ? 'Поставь галочку' : 'Сними галочку'
    return action.option === undefined ? { address: target, say } : { address: `${target}/opt:${action.option}`, say, value: label(action.option) }
  }
  if (label(action.value) === '') return { address: target, say: 'Очисти поле' }
  if (action.do === 'type') return { address: target, say: 'Впиши', value: action.value }
  const option = `${target}/opt:${action.value}`
  return { address: onScreen(option) ? option : target, say: 'Выбери', value: label(action.value) }
}

/** Дорога к цели словами, для панели: какой пункт меню, вкладка или кнопка сейчас нужны. */
export function wayInWords(target: string, s: Snapshot): string {
  if (target === 'msg/ok') return 'Прочитай сообщение и закрой его'
  const t = parseTarget(target)
  if (t.type === 'menu') {
    const label = findMenuItem(t.path, s.version)?.label ?? ''
    return t.path.length > 1 ? `Выбери ${label} в подменю ${findMenuItem(t.path.slice(0, 1), s.version)?.label ?? ''}` : `Нажми ${label} в меню слева`
  }
  const tabs = t.type === 'window-tab' ? visibleTabs(windowDef(t.windowId), s.version) : t.type === 'dialog' ? visibleTabs(dialogDef(t.defId), s.version) : []
  const tab = tabs.find((item) => item.id === (t.type === 'window-tab' ? t.tabId : t.type === 'dialog' ? t.id : ''))
  return tab ? `Открой вкладку ${tab.label}` : 'Нажми синий плюс'
}
