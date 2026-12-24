import { findItem, moveBefore, removeItem, updateItem } from '@/core/router/edit'
import { stateBefore } from '@/core/router/presets'
import { runtimeOf } from '@/core/router/runtime'
import type { CollectionKey, Item, RosVersion } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import { useApp } from '@/store'
import type { WbWindow } from '@/store/winbox'
import { WINDOWS } from '../config/registry'
import { dialogDef, findMenuItem, inVersion, questDef, visibleTabs, windowDef, wizardDef } from './lookup'
import { questProgress, stepTitle } from './progress'
import { parseTarget, type Target } from './targets'
import type { ButtonRun, Ctx, ListDef, Outcome, Snapshot, ToolRunState, WizardDef, WizardPage } from './types'

/**
 * Поведение WinBox. Интерфейс только рисует состояние и зовёт эти функции с адресом элемента,
 * поэтому мышь ученика, кнопка «Показать» и тесты идут одной дорогой.
 */
const app = () => useApp.getState()

export function currentCtx(): Ctx {
  const { config, version } = app()
  return { config, version, runtime: runtimeOf(config, version) }
}

export function currentSnapshot(): Snapshot {
  const { windows, openMenu, openAddMenu, safeModeBackup, activeQuest } = app()
  return { ...currentCtx(), windows, openMenu, openAddMenu, safeMode: safeModeBackup !== null, confirmed: new Set(activeQuest?.confirmed) }
}

// ---------- окна ----------

const topZ = (windows: WbWindow[]) => Math.max(0, ...windows.map((w) => w.z))

function putWindow(window: Pick<WbWindow, 'key' | 'kind' | 'defId' | 'tab'> & Partial<WbWindow>) {
  app().setWindows((windows) => {
    const before = windows.find((w) => w.key === window.key)
    const n = windows.length % 7
    const place = window.kind === 'window' ? { x: 16 + n * 26, y: 14 + n * 24 } : { x: 96 + n * 30, y: 36 + n * 22 }
    const next: WbWindow = { ...place, maximized: false, selected: null, itemId: null, draft: {}, touched: [], ...(before ? { x: before.x, y: before.y } : {}), ...window, z: topZ(windows) + 1 }
    return [...windows.filter((w) => w.key !== window.key), next]
  })
}

const patchWindow = (key: string, patch: Partial<WbWindow>) => app().setWindows((windows) => windows.map((w) => (w.key === key ? { ...w, ...patch } : w)))
const windowByKey = (key: string) => app().windows.find((w) => w.key === key)

export function openWindow(windowId: string, tabId?: string) {
  const def = windowDef(windowId)
  const tabs = visibleTabs(def, app().version)
  const known = windowByKey(`window:${windowId}`)
  const tab = tabs.find((item) => item.id === (tabId ?? known?.tab)) ?? tabs[0]
  // Открытый инструмент помнит, что в него вписали, и не останавливается.
  const draft = known?.draft ?? def.tool?.create(currentCtx()) ?? {}
  putWindow({ key: `window:${windowId}`, kind: 'window', defId: windowId, tab: tab?.id ?? '', selected: known?.tab === tab?.id ? (known?.selected ?? null) : null, draft })
}

export function openDialog(dialogId: string, options: { itemId?: string; arg?: string } = {}) {
  const def = dialogDef(dialogId)
  const ctx = currentCtx()
  const draft = options.itemId === undefined ? def.create?.(ctx, options.arg) : def.load?.(options.itemId, ctx)
  if (!draft) return
  putWindow({ key: `dialog:${dialogId}`, kind: 'dialog', defId: dialogId, tab: visibleTabs(def, ctx.version)[0]?.id ?? '', itemId: options.itemId ?? null, draft, touched: [] })
}

export function openWizard(wizardId: string) {
  const def = wizardDef(wizardId)
  const ctx = currentCtx()
  const draft = def.create(ctx)
  putWindow({ key: `wizard:${wizardId}`, kind: 'wizard', defId: wizardId, tab: wizardPages(def, draft, ctx)[0]?.id ?? 'done', draft, touched: [] })
}

function closeWindow(key: string) {
  app().setWindows((windows) => windows.filter((w) => w.key !== key))
  settleQuest()
}

export function focusWindow(key: string) {
  const { windows } = app()
  if (windowByKey(key)?.z !== topZ(windows)) patchWindow(key, { z: topZ(windows) + 1 })
}

export const moveWindow = (key: string, x: number, y: number) => patchWindow(key, { x, y })
export const toggleMaximized = (key: string) => patchWindow(key, { maximized: !windowByKey(key)?.maximized })

// ---------- меню, панель, версия ----------

export function switchVersion(version: RosVersion) {
  const state = app()
  if (state.version === version) return
  state.setVersion(version)
  state.setOpenMenu(null)
  state.setOpenAddMenu(null)
  // Диалоги и мастера закрываем: их поля могли измениться. Списки остаются, Wireless сменяется на WiFi и обратно.
  const lists = state.windows.filter((w) => w.kind === 'window').sort((a, b) => a.z - b.z)
  state.setWindows(() => [])
  for (const w of lists) {
    const def = windowDef(w.defId)
    const id = inVersion(def, version) ? w.defId : def.counterpart
    if (!id) continue
    openWindow(id, id === w.defId ? w.tab : def.counterpartTabs?.[w.tab])
    patchWindow(`window:${id}`, { x: w.x, y: w.y, maximized: w.maximized })
  }
}

function clickMenu(path: string[]) {
  const state = app()
  const item = findMenuItem(path, state.version)
  if (!item) return
  if (item.children) return state.setOpenMenu(state.openMenu === item.id ? null : item.id)
  state.setOpenMenu(null)
  if (item.stub) state.setMessage({ kind: 'info', text: item.stub })
  else if (item.opens && 'window' in item.opens) openWindow(item.opens.window)
  else if (item.opens) openDialog(item.opens.dialog, dialogDef(item.opens.dialog).load ? { itemId: item.opens.dialog } : {})
}

function clickBar(id: string) {
  const state = app()
  if (id === 'version') switchVersion(state.version === 'v6' ? 'v7' : 'v6')
  else if (id === 'undo') state.undo()
  else if (id === 'redo') state.redo()
  else if (id === 'safe') state.setSafeModeBackup(state.safeModeBackup ? null : state.config)
}

/** Обрыв связи при включённом Safe Mode: роутер возвращает настройки на момент включения. */
export function dropConnection() {
  const state = app()
  if (state.safeModeBackup) state.loadConfig(state.safeModeBackup)
  state.setSafeModeBackup(null)
  state.setWindows(() => [])
}

// ---------- списки ----------

function commit(outcome: Outcome): boolean {
  if ('error' in outcome) {
    app().setMessage({ kind: 'error', text: outcome.error })
    return false
  }
  app().changeConfig(() => outcome)
  return true
}

function runButton(run: ButtonRun, rowId: string | null) {
  if ('window' in run) openWindow(run.window, run.tab)
  else if ('dialog' in run) openDialog(run.dialog, { arg: run.arg })
  else if ('wizard' in run) openWizard(run.wizard)
  else if ('stub' in run) app().setMessage({ kind: 'info', text: run.stub })
  else commit(run.apply(currentCtx(), rowId))
}

function listOf(windowId: string, tabId: string): ListDef | undefined {
  return windowDef(windowId).tabs.find((tab) => tab.id === tabId)?.list
}

/** Можно ли трогать запись. Динамических записей (флаг D) в настройках нет, их менять нельзя. */
function refusal(list: ListDef, rowId: string, operation: 'remove' | 'disable'): string | null {
  const ctx = currentCtx()
  const own = list.refuse?.(rowId, operation, ctx) ?? null
  if (own || !list.collection) return own
  return findItem(ctx.config, list.collection, rowId) ? null : `Couldn't ${operation} entry - can not change dynamic entry (6)`
}

/** Что нельзя удалить из списка (например, профиль, который занят), нельзя и кнопкой Remove в диалоге: запрет описан один раз, в списке. */
function removalError(collection: CollectionKey, itemId: string, operation: 'remove' | 'disable' = 'remove'): string | null {
  const lists = WINDOWS.flatMap((def) => def.tabs.flatMap((tab) => (tab.list?.collection === collection ? [tab.list] : [])))
  return lists.map((list) => refusal(list, itemId, operation)).find((error) => error !== null) ?? null
}

/**
 * Галочка, крестик и комментарий меняют запись сразу, мимо черновика. Открытый диалог этой записи обязан о них узнать:
 * часть диалогов пишет черновик целиком, и OK вернул бы старое.
 */
function patchItem(collection: CollectionKey, itemId: string, patch: Partial<Omit<Item, 'id'>>) {
  app().changeConfig((config) => updateItem(config, collection, itemId, patch))
  app().setWindows((windows) => windows.map((w) => (w.kind === 'dialog' && w.itemId === itemId ? { ...w, draft: { ...w.draft, ...patch } } : w)))
}

function clickList(t: Extract<Target, { type: 'list' }>) {
  const state = app()
  const key = `window:${t.windowId}`
  const list = listOf(t.windowId, t.tabId)
  const selected = windowByKey(key)?.selected ?? null
  if (t.part === 'row') return patchWindow(key, { selected: t.id })
  if (!list) return
  if (t.part === 'add') {
    const choice = list.add && 'menu' in list.add ? list.add.menu.find((item) => item.id === t.id) : undefined
    state.setOpenAddMenu(null)
    if (choice) runButton(choice.run, selected)
    return
  }
  if (t.id === 'add') {
    if (!list.add) return
    const self = `win:${t.windowId}/${t.tabId}/btn:add`
    if ('menu' in list.add) state.setOpenAddMenu(state.openAddMenu === self ? null : self)
    else openDialog(list.add.dialog, { arg: list.add.arg })
    return
  }
  const custom = list.buttons?.find((button) => button.id === t.id)
  if (custom) {
    if (!custom.needsRow || selected) runButton(custom.run, selected)
    return
  }
  if (!list.collection || !selected) return
  if (t.id === 'comment') return openComment(list.collection, selected)
  const operation = t.id === 'remove' ? 'remove' : 'disable'
  if (operation === 'disable' && list.alwaysOn) return
  const error = refusal(list, selected, operation)
  if (error) return state.setMessage({ kind: 'error', text: error })
  const { collection } = list
  if (operation === 'remove') {
    state.changeConfig((config) => removeItem(config, collection, selected))
    patchWindow(key, { selected: null })
  } else {
    patchItem(collection, selected, { disabled: t.id === 'disable' })
  }
}

function openComment(collection: CollectionKey, itemId: string) {
  const item = findItem(app().config, collection, itemId)
  if (item) app().setCommentFor({ collection, itemId, text: item.comment })
}

export function saveComment(text: string) {
  const state = app()
  const { commentFor } = state
  if (commentFor) patchItem(commentFor.collection, commentFor.itemId, { comment: text })
  state.setCommentFor(null)
  settleQuest()
}

/** Двойной щелчок по строке списка. */
export function openRow(target: string) {
  const t = parseTarget(target)
  if (t.type !== 'list' || t.part !== 'row') return
  patchWindow(`window:${t.windowId}`, { selected: t.id })
  const goal = listOf(t.windowId, t.tabId)?.open?.(t.id, currentCtx())
  if (goal) openDialog(goal.dialog, { itemId: goal.itemId })
  settleQuest()
}

/** Перетащить строку на место строки beforeRowId; null - в самый низ. */
export function dragRow(target: string, beforeRowId: string | null) {
  const t = parseTarget(target)
  if (t.type !== 'list' || t.part !== 'row') return
  const list = listOf(t.windowId, t.tabId)
  if (!list?.reorder || !list.collection) return
  const { collection } = list
  app().changeConfig((config) => moveBefore(config, collection, t.id, beforeRowId))
  settleQuest()
}

// ---------- диалоги и мастер ----------

/** Записать значение поля: string, boolean или string[] - по виду поля. */
export function setField(target: string, value: unknown) {
  const t = parseTarget(target)
  if (t.type !== 'dialog' && t.type !== 'wizard' && t.type !== 'tool') return
  const w = windowByKey(`${t.type === 'tool' ? 'window' : t.type}:${t.defId}`)
  if (!w) return
  // Поменяли поле у запущенного инструмента: старые строки были про другое, поэтому останавливаем.
  const halt = t.type === 'tool' ? { running: false } : {}
  patchWindow(w.key, { draft: { ...w.draft, ...halt, [t.id]: value }, touched: [...new Set([...w.touched, t.id])] })
  settleQuest()
}

/** Квадратик «!» перед значением: условие наоборот. */
export function setNegation(target: string, on: boolean) {
  const t = parseTarget(target)
  if (t.type !== 'dialog') return
  const w = windowByKey(`dialog:${t.defId}`)
  if (!w) return
  const not = ((w.draft.not as string[] | undefined) ?? []).filter((key) => key !== t.id)
  patchWindow(w.key, { draft: { ...w.draft, not: on ? [...not, t.id] : not } })
}

/** Ученик жмёт OK, а квест ещё ждёт поле в этом же окне: напоминаем, вместо того чтобы сохранить половину. */
function heldByQuest(host: 'dlg' | 'wiz', defId: string): boolean {
  const { activeQuest, version, setNudge } = app()
  if (!activeQuest || activeQuest.version !== version) return false
  const s = currentSnapshot()
  const { step, finished } = questProgress(questDef(activeQuest.id, activeQuest.version), s)
  const target = typeof step.target === 'function' ? step.target(s) : step.target
  if (finished || !target.startsWith(`${host}:${defId}/field:`)) return false
  setNudge(`Рано: сначала «${stepTitle(step, s)}».`)
  return true
}

function saveDialog(w: WbWindow): string | null {
  const def = dialogDef(w.defId)
  const ctx = currentCtx()
  if (w.itemId !== null && def.locked?.(w.itemId, ctx)) return w.itemId
  const error = def.validate?.(w.draft, ctx, w.itemId)
  if (error) {
    app().setMessage({ kind: 'error', text: error })
    return null
  }
  const saved = def.save(w.draft, ctx, w.itemId)
  app().changeConfig(() => saved.config)
  return saved.itemId
}

function clickDialogButton(defId: string, id: string) {
  const state = app()
  const def = dialogDef(defId)
  const w = windowByKey(`dialog:${defId}`)
  if (!w) return
  if (id === 'cancel') return closeWindow(w.key)
  if (id === 'ok' || id === 'apply') {
    if (heldByQuest('dlg', defId)) return
    const itemId = saveDialog(w)
    if (itemId === null) return
    if (id === 'ok') return closeWindow(w.key)
    return patchWindow(w.key, { itemId, draft: def.load?.(itemId, currentCtx()) ?? w.draft, touched: [] })
  }
  const custom = def.buttons?.find((button) => button.id === id)
  if (custom) {
    if ('stub' in custom.run) return state.setMessage({ kind: 'info', text: custom.run.stub })
    if (!commit(custom.run.apply(currentCtx(), w.draft, w.itemId))) return
    const fresh = w.itemId === null ? null : def.load?.(w.itemId, currentCtx())
    return custom.run.close || !fresh ? closeWindow(w.key) : patchWindow(w.key, { draft: fresh, touched: [] })
  }
  const { collection } = def
  if (!collection || def.without?.(w.itemId, currentCtx()).some((name) => name === id)) return
  if (id === 'copy') return patchWindow(w.key, { itemId: null, touched: [] })
  if (id === 'disable') {
    const disabled = !w.draft.disabled
    const refused = disabled && w.itemId !== null ? removalError(collection, w.itemId, 'disable') : null
    if (refused) return state.setMessage({ kind: 'error', text: refused })
    return w.itemId === null ? patchWindow(w.key, { draft: { ...w.draft, disabled } }) : patchItem(collection, w.itemId, { disabled })
  }
  if (w.itemId === null) return
  if (id === 'comment') return openComment(collection, w.itemId)
  if (id === 'remove') {
    const { itemId } = w
    if (!findItem(state.config, collection, itemId)) return state.setMessage({ kind: 'error', text: "Couldn't remove entry - can not change dynamic entry (6)" })
    const error = removalError(collection, itemId)
    if (error) return state.setMessage({ kind: 'error', text: error })
    state.changeConfig((config) => removeItem(config, collection, itemId))
    closeWindow(w.key)
  }
}

/** Страницы мастера, которые видны при таких ответах. */
export function wizardPages(def: WizardDef, draft: Record<string, unknown>, ctx: Ctx): WizardPage[] {
  return def.pages.filter((page) => page.when?.(draft, ctx) ?? true)
}

function clickWizardButton(defId: string, id: string) {
  const def = wizardDef(defId)
  const w = windowByKey(`wizard:${defId}`)
  if (!w) return
  const ctx = currentCtx()
  const pages = wizardPages(def, w.draft, ctx)
  const at = pages.findIndex((page) => page.id === w.tab)
  if (id === 'cancel' || id === 'ok') return closeWindow(w.key)
  if (id === 'back') return at > 0 ? patchWindow(w.key, { tab: pages[at - 1]!.id }) : undefined
  if (id !== 'next' || at < 0 || heldByQuest('wiz', defId)) return
  const error = pages[at]!.validate?.(w.draft, ctx)
  if (error) return app().setMessage({ kind: 'error', text: error })
  const next = wizardPages(def, w.draft, ctx)[at + 1]
  if (next) return patchWindow(w.key, { tab: next.id, draft: next.enter?.(w.draft, ctx) ?? w.draft })
  app().changeConfig(() => def.finish(w.draft, ctx))
  patchWindow(w.key, { tab: 'done' })
}

// ---------- инструменты ----------

export const stopTool = (defId: string) => {
  const w = windowByKey(`window:${defId}`)
  if (w?.draft.running) patchWindow(w.key, { draft: { ...w.draft, running: false } })
}

function clickTool(defId: string, id: string) {
  const w = windowByKey(`window:${defId}`)
  const tool = windowDef(defId).tool
  if (!w || !tool) return
  if (id === 'close') return closeWindow(w.key)
  if (id === 'stop') return stopTool(defId)
  if (id !== 'start') return
  const refused = tool.refuse?.(w.draft, currentCtx())
  if (refused) return app().setMessage(refused)
  patchWindow(w.key, { selected: null, draft: { ...w.draft, running: true, run: ((w.draft as ToolRunState).run ?? 0) + 1 } })
}

// ---------- единая точка для щелчка ----------

export function clickTarget(target: string) {
  const state = app()
  if (state.nudge) state.setNudge(null)
  if (target === 'msg/ok') return state.setMessage(null)
  const t = parseTarget(target)
  const isAdd = t.type === 'list' && t.part === 'btn' && t.id === 'add'
  if (state.openAddMenu && !isAdd && !(t.type === 'list' && t.part === 'add')) state.setOpenAddMenu(null)
  if (t.type === 'menu') clickMenu(t.path)
  else if (t.type === 'bar') clickBar(t.id)
  else if (t.type === 'close') closeWindow(`${t.host}:${t.defId}`)
  else if (t.type === 'window-tab') patchWindow(`window:${t.windowId}`, { tab: t.tabId, selected: null })
  else if (t.type === 'list') clickList(t)
  else if (t.type === 'tool') clickTool(t.defId, t.id)
  else if (t.part === 'tab') patchWindow(`${t.type}:${t.defId}`, { tab: t.id })
  else if (t.part === 'btn') {
    if (t.type === 'dialog') clickDialogButton(t.defId, t.id)
    else clickWizardButton(t.defId, t.id)
  }
  settleQuest()
}

// ---------- квесты ----------

/** Роутер ставится в состояние «предыдущие квесты выполнены», чтобы у всех был одинаковый старт. */
export function startQuest(id: QuestId, version: RosVersion = app().version) {
  const state = app()
  state.setWindows(() => [])
  state.setMessage(null)
  state.setCommentFor(null)
  state.setSafeModeBackup(null)
  if (state.version !== version) switchVersion(version)
  state.setOpenMenu(null)
  state.setOpenAddMenu(null)
  state.loadConfig(stateBefore(id, version))
  state.beginQuest(id, version)
}

export function confirmStep(stepId: string) {
  app().confirmStep(stepId)
  settleQuest()
}

/** После каждого действия проверяем, не пройден ли квест. */
function settleQuest() {
  const { activeQuest, version, completeQuest } = app()
  if (!activeQuest || activeQuest.version !== version) return
  if (questProgress(questDef(activeQuest.id, activeQuest.version), currentSnapshot()).finished) completeQuest()
}
