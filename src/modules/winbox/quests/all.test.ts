import { beforeEach, describe, expect, it } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { runtimeOf } from '@/core/router/runtime'
import type { RosVersion } from '@/core/router/types'
import { QUESTS } from '@/shared/quests'
import { useApp } from '@/store'
import { VERSION_DIFF, VERSION_DIFF_NOTES } from '../config/version-diff'
import { DIALOGS, MENU, QUEST_DEFS, WINDOWS, WIZARDS } from '../config/registry'
import { playQuest, type Move } from '../engine/driver'
import { dialogDef, findMenuItem, inVersion, questDef, visibleTabs, windowDef, wizardDef } from '../engine/lookup'
import { parseTarget } from '../engine/targets'
import type { Ctx, FieldDef, Snapshot, StepAction } from '../engine/types'

/** Проверки, одинаковые для всех квестов, окон и диалогов. Свои ошибки каждого квеста - в соседних файлах. */
const versions: RosVersion[] = ['v6', 'v7']
const cases = QUESTS.flatMap(({ id }) => versions.map((version) => [id, version] as const))

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

// ---------- на что показывает подсветка ----------

const LIST_BUTTONS = ['remove', 'enable', 'disable', 'comment']
const KIND: Partial<Record<StepAction['do'], FieldDef['kind'][]>> = { type: ['text'], select: ['select'], check: ['check', 'checks'], multi: ['multi'] }

/** Что не так с полем: оно спрятано, другого вида или в нём нет нужного варианта. */
function fieldProblem(field: FieldDef | undefined, action: StepAction, draft: Record<string, unknown>, s: Snapshot): string | null {
  if (!field || !inVersion(field, s.version) || ('when' in field && field.when && !field.when(draft, s))) return 'поля на экране нет'
  if (action.do === 'look') return null
  if (!KIND[action.do]?.includes(field.kind)) return `поле вида ${field.kind}, а действие ${action.do}`
  if ('readOnly' in field && (typeof field.readOnly === 'function' ? field.readOnly(draft, s) : field.readOnly)) return 'поле только для чтения'
  const wanted = action.do === 'select' ? [action.value] : action.do === 'multi' ? action.values : action.do === 'check' && action.option !== undefined ? [action.option] : []
  const options = 'options' in field && field.options ? (typeof field.options === 'function' ? field.options(s, draft) : field.options) : null
  const absent = options && wanted.filter((value) => !options.some((option) => option.value === value))
  return absent && absent.length > 0 ? `нет варианта ${absent.join(', ')}` : null
}

/** Есть ли в этой версии элемент, на который квест сейчас показывает. null - всё в порядке. */
function problem({ target, action }: Move, s: Snapshot): string | null {
  const t = parseTarget(target)
  if (t.type === 'bar') return ['version', 'safe', 'undo', 'redo'].includes(t.id) ? null : 'такой кнопки вверху нет'
  if (t.type === 'menu') return findMenuItem(t.path, s.version) ? null : 'такого пункта меню нет'
  if (t.type === 'close') return null
  if (t.type === 'window-tab' || t.type === 'list') {
    if (!s.windows.some((w) => w.key === `window:${t.windowId}`)) return 'окно закрыто'
    const tab = visibleTabs(windowDef(t.windowId), s.version).find((item) => item.id === t.tabId)
    if (!tab) return 'такой вкладки нет'
    if (t.type === 'window-tab') return null
    const { list } = tab
    if (!list) return 'на вкладке нет списка'
    if (t.part === 'row') return list.rows(s).some((row) => row.id === t.id) ? null : 'такой строки нет'
    if (t.part === 'add') return list.add && 'menu' in list.add && list.add.menu.some((item) => item.id === t.id && inVersion(item, s.version)) ? null : 'в списке у плюса такого нет'
    if (t.id === 'add') return list.add ? null : 'плюса нет'
    if (LIST_BUTTONS.includes(t.id)) return list.collection && !(list.alwaysOn && ['enable', 'disable'].includes(t.id)) ? null : 'такой кнопки нет'
    return list.buttons?.some((button) => button.id === t.id && inVersion(button, s.version)) ? null : 'такой кнопки нет'
  }
  const w = s.windows.find((item) => item.key === `${t.type}:${t.defId}`)
  if (!w) return 'окно закрыто'
  if (t.type === 'wizard') {
    if (t.part === 'field') return fieldProblem(wizardDef(t.defId).pages.find((page) => page.id === w.tab && inVersion(page.field, s.version))?.field, action, w.draft, s)
    return (w.tab === 'done' ? ['ok'] : ['back', 'next', 'cancel']).includes(t.id) ? null : 'такой кнопки нет'
  }
  const def = dialogDef(t.defId)
  const tabs = visibleTabs(def, s.version)
  if (t.part === 'tab') return tabs.some((tab) => tab.id === t.id) ? null : 'такой вкладки нет'
  if (t.part === 'field') return fieldProblem(tabs.find((tab) => tab.id === w.tab)?.fields?.find((field) => field.key === t.id), action, w.draft, s)
  return ['ok', 'cancel', 'apply'].includes(t.id) || def.buttons?.some((button) => button.id === t.id && inVersion(button, s.version)) ? null : 'такой кнопки нет'
}

describe.each(cases)('квест %s в %s', (id, version) => {
  it('приводит роутер к эталону, и каждая подсказка показывает на то, что есть на экране', () => {
    const problems: string[] = []
    playQuest(id, version, (move, s) => {
      const text = problem(move, s)
      if (text) problems.push(`${move.target}: ${text}`)
    })
    expect(problems).toEqual([])
    expect(useApp.getState().config).toEqual(stateAfter(id, version))
    expect(useApp.getState().completed).toEqual({ [`${id}:${version}`]: true })
  })

  it('объясняет каждый этап и каждый шаг', () => {
    const { intro, stages, outro } = questDef(id, version)
    expect(intro).not.toBe('')
    expect(outro.length).toBeGreaterThan(0)
    for (const stage of stages) {
      expect(stage.title && stage.why, stage.id).toBeTruthy()
      for (const step of stage.steps) expect(step.title && step.text, step.id).toBeTruthy()
    }
  })
})

// ---------- слова ----------

/** Все строки описания вместе с дорогой к ним. Функции пропускаем: их результат зависит от настроек. */
function strings(value: unknown, path: string): [string, string][] {
  if (typeof value === 'string') return [[path, value]]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, item]) => strings(item, `${path}.${key}`))
}
const named = (group: string, defs: { id: string }[]) => defs.flatMap((def) => strings(def, `${group}.${def.id}`))
const all = [
  ...named('окно', WINDOWS),
  ...named('диалог', DIALOGS),
  ...named('мастер', WIZARDS),
  ...QUEST_DEFS.flatMap((def) => strings(def, `квест.${def.id}.${def.version}`)),
  ...versions.flatMap((version) => strings(MENU[version], `меню.${version}`)),
  ...strings([VERSION_DIFF, VERSION_DIFF_NOTES], 'сводка'),
]
const russian = all.filter(([, text]) => /[а-яё]/i.test(text))

describe('слова', () => {
  it.each<[string, RegExp]>([
    ['команд консоли', /(^|[\s«(])\/(ip|interface|system|tool|routing|queue|user|import|export)\b/],
    ['дефиса вместо тире', / - /],
    ['прямых кавычек', /"/],
    ['восклицаний', /!(?!»)/],
    ['двойных пробелов', / {2}/],
  ])('в русских пояснениях нет %s', (_name, pattern) => {
    expect(russian.length).toBeGreaterThan(500)
    expect(russian.filter(([, text]) => pattern.test(text))).toEqual([])
  })

  it('подписи внутри макета только на английском', () => {
    const ctx = (version: RosVersion): Ctx => {
      const config = stateAfter('vlan', version)
      return { config, version, runtime: runtimeOf(config, version) }
    }
    // Названия этапов и шагов квеста - слова тренера, их здесь не проверяем.
    const labels = all.filter(([path]) => !path.startsWith('квест') && /\.(label|title|text|doneText)$/.test(path) && !path.startsWith('сводка'))
    const options = versions.flatMap((version) =>
      DIALOGS.flatMap((def) =>
        def.tabs.flatMap((tab) =>
          (tab.fields ?? []).flatMap((field): [string, string][] =>
            'options' in field && field.options ? (typeof field.options === 'function' ? field.options(ctx(version), def.create?.(ctx(version)) ?? {}) : field.options).map((option) => [`${def.id}.${field.key}`, option.label]) : [],
          ),
        ),
      ),
    )
    expect(labels.length).toBeGreaterThan(300)
    expect([...labels, ...options].filter(([, text]) => /[а-яё]/i.test(text))).toEqual([])
  })

  it('у каждого окна сказано, что это, у каждого поля — что писать, а пустых вкладок нет', () => {
    const silent: string[] = []
    const check = (path: string, text: string | undefined) => {
      if (!text) silent.push(path)
    }
    for (const def of [...WINDOWS, ...DIALOGS, ...WIZARDS]) check(`${def.id}: about`, def.about)
    for (const def of WINDOWS) for (const tab of def.tabs) check(`${def.id}/${tab.id}`, tab.stub ?? (tab.list ? 'список' : ''))
    for (const def of DIALOGS) {
      for (const tab of def.tabs) {
        check(`${def.id}/${tab.id}`, tab.stub ?? (tab.fields ? 'поля' : ''))
        for (const field of tab.fields ?? []) if (field.kind !== 'divider') check(`${def.id}/${tab.id}/${field.key}`, field.hint)
      }
    }
    for (const def of WIZARDS) for (const page of def.pages) check(`${def.id}/${page.id}`, page.field.hint)
    expect(silent).toEqual([])
  })
})
