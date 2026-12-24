import type { Snapshot } from './types'
import { dialogDef, menuPathTo, visibleTabs, windowDef } from './lookup'

/**
 * Адреса элементов макета. Каждый кликабельный элемент рисуется с атрибутом data-wb="адрес",
 * по нему работают подсветка, кнопка «Показать» и тесты.
 *
 *   menu:ip                              пункт левого меню
 *   menu:ip.firewall                     пункт подменю
 *   win:firewall/tab:nat                 вкладка окна
 *   win:firewall/nat/btn:add             кнопка панели инструментов на вкладке nat
 *                                        (add, remove, enable, disable, comment и свои id)
 *   win:interfaces/interface/add:vlan    вариант из списка у кнопки «+»
 *   win:firewall/nat/row:nat:1           строка списка
 *   win:firewall/close                   крестик окна (так же dlg:... и wiz:...)
 *   win:ping/field:to                    поле окна-инструмента
 *   win:ping/btn:start                   его кнопка (start, stop, close)
 *   dlg:nat-rule/tab:action              вкладка диалога
 *   dlg:nat-rule/field:chain             поле
 *   dlg:nat-rule/btn:ok                  кнопка (ok, cancel, apply, disable, comment, copy, remove и свои id)
 *   wiz:dhcp-setup/field:iface           поле мастера
 *   wiz:dhcp-setup/btn:next              кнопка мастера (back, next, cancel; на последней странице ok)
 *   bar:version, bar:safe, bar:undo, bar:redo
 */
export type Target =
  | { type: 'menu'; path: string[] }
  | { type: 'bar'; id: string }
  | { type: 'close'; host: 'window' | 'dialog' | 'wizard'; defId: string }
  | { type: 'window-tab'; windowId: string; tabId: string }
  | { type: 'list'; windowId: string; tabId: string; part: 'btn' | 'add' | 'row'; id: string }
  | { type: 'tool'; defId: string; part: 'field' | 'btn'; id: string }
  | { type: 'dialog' | 'wizard'; defId: string; part: 'tab' | 'field' | 'btn'; id: string }

/** «row:nat:1» -> ['row', 'nat:1'] */
function split(text: string): [string, string] {
  const at = text.indexOf(':')
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)]
}

export function parseTarget(target: string): Target {
  const [head = '', second = '', third] = target.split('/')
  const [type, id] = split(head)
  if (type === 'menu') return { type, path: id.split('.') }
  if (type === 'bar') return { type, id }
  const host = type === 'win' ? 'window' : type === 'dlg' ? 'dialog' : 'wizard'
  if (second === 'close') return { type: 'close', host, defId: id }
  if (type === 'win') {
    if (third === undefined) {
      const [part, partId] = split(second)
      return part === 'tab' ? { type: 'window-tab', windowId: id, tabId: partId } : { type: 'tool', defId: id, part: part as 'field' | 'btn', id: partId }
    }
    const [part, partId] = split(third)
    return { type: 'list', windowId: id, tabId: second, part: part as 'btn' | 'add' | 'row', id: partId }
  }
  const [part, partId] = split(second)
  return { type: host as 'dialog' | 'wizard', defId: id, part: part as 'tab' | 'field' | 'btn', id: partId }
}

const menuTarget = (path: string[], s: Snapshot): string => {
  // Подменю закрыто: сначала надо раскрыть его родителя.
  return path.length > 1 && s.openMenu !== path[0] ? `menu:${path[0]}` : `menu:${path.join('.')}`
}

/**
 * Что подсветить прямо сейчас, чтобы дойти до цели. Окно закрыто - пункт меню, открыта другая вкладка - нужная вкладка,
 * список «+» закрыт - сама кнопка «+». Если цель уже на экране, вернётся она сама.
 */
export function resolveTarget(target: string, s: Snapshot): string {
  const t = parseTarget(target)
  if (t.type === 'menu') return menuTarget(t.path, s)
  if (t.type === 'window-tab' || t.type === 'list') {
    const open = s.windows.find((w) => w.key === `window:${t.windowId}`)
    if (!open) return menuTarget(menuPathTo({ window: t.windowId }, s.version), s)
    if (t.type === 'window-tab') return target
    // У окна с единственной вкладкой полоски вкладок нет.
    if (open.tab !== t.tabId && visibleTabs(windowDef(t.windowId), s.version).length > 1) return `win:${t.windowId}/tab:${t.tabId}`
    const add = `win:${t.windowId}/${t.tabId}/btn:add`
    return t.part === 'add' && s.openAddMenu !== add ? add : target
  }
  if (t.type === 'tool') return s.windows.some((w) => w.key === `window:${t.defId}`) ? target : menuTarget(menuPathTo({ window: t.defId }, s.version), s)
  if (t.type === 'dialog') {
    const open = s.windows.find((w) => w.key === `dialog:${t.defId}`)
    if (!open) {
      const path = menuPathTo({ dialog: t.defId }, s.version)
      return path.length > 0 ? menuTarget(path, s) : target
    }
    if (t.part !== 'field') return target
    const home = dialogDef(t.defId).tabs.find((tab) => tab.fields?.some((field) => field.key === t.id) && (!tab.versions || tab.versions.includes(s.version)))
    return home && home.id !== open.tab ? `dlg:${t.defId}/tab:${home.id}` : target
  }
  return target
}
