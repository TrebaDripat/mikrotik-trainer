import { create, type StoreApi, type UseBoundStore } from 'zustand'
import type { WorkId } from '@/shared/devops/works'
import { readSession, writeSession } from '@/shared/session'
import { useApp } from '@/store'
import { plain } from './ansi'
import { benchKey, registerBench } from './registry'
import type { BenchConfig, EditFile, FixDef, Move, Now, Ran, RunResult, WorkDef } from './types'

export interface ScreenItem {
  id: number
  /** in - набранная строка с приглашением, out - ответ, note - реплика тренажёра. */
  kind: 'in' | 'out' | 'note'
  prompt?: string
  text: string
}

/** Начатое задание. */
export interface Active<S> {
  id: WorkId
  /** Номер шага; у поломок не меняется. */
  step: number
  ran: Ran[]
  /** Стенд в начале шага и в начале задания. */
  before: S
  start: S
  /** Сколько подсказок открыто. */
  hints: number
  /** Что значит только что сделанный шаг. */
  saw: string | null
  /** Реплика «сделано не то». */
  slip: string | null
}

export interface BenchState<S> {
  state: S
  screen: ScreenItem[]
  /** Набранные строки: по ним ходят стрелками вверх и вниз. */
  typed: string[]
  /** Что стоит в строке ввода. */
  draft: string
  editor: EditFile | null
  active: Active<S> | null
  closed: { id: WorkId; gaveUp: boolean } | null
  tab: 'learn' | 'fix'
  /** Выполнить строку. */
  enter: (line: string) => void
  setDraft: (draft: string) => void
  /** Поменять стенд кнопкой или мышкой, без терминала. note - строка на экране о том, что произошло. */
  act: (change: (state: S) => S, note?: string) => void
  saveFile: (text: string) => void
  closeEditor: () => void
  begin: (id: WorkId) => void
  openHint: () => void
  /** Закончить поломку: починено или показать разбор. */
  finish: (gaveUp: boolean) => void
  leave: () => void
  setTab: (tab: 'learn' | 'fix') => void
}

export type Bench<S> = UseBoundStore<StoreApi<BenchState<S>>> & { config: BenchConfig<S>; def: (id: WorkId) => WorkDef<S> | undefined }

/** Сколько строк экрана и ввода помним. */
const SCREEN = 300
const TYPED = 100

/** Пройти все шаги, которые уже выполнены: ученик мог сделать два дела одной командой. */
export function advance<S>(def: WorkDef<S>, active: Active<S>, state: S): { active: Active<S>; done: boolean } {
  if (def.kind === 'fix') return { active, done: false }
  let now = active
  while (now.step < def.steps.length) {
    const step = def.steps[now.step]!
    const seen: Now<S> = { state, before: now.before, ran: now.ran }
    if (!step.done(seen)) return { active: { ...now, slip: step.slip?.(seen) ?? null }, done: false }
    now = { ...now, step: now.step + 1, ran: [], before: state, saw: step.saw, slip: null }
  }
  return { active: now, done: true }
}

/** Все проверки поломки проходят и ремонт не навредил. */
export function fixState<S>(def: FixDef<S>, state: S, start: S) {
  const failed = def.checks.filter((check) => !check.ok(state))
  const careless = failed.length === 0 ? (def.careless?.(state, start) ?? null) : null
  return { failed, careless, ready: failed.length === 0 && careless === null }
}

const fresh = <S,>(id: WorkId, state: S): Active<S> => ({ id, step: 0, ran: [], before: state, start: state, hints: 0, saw: null, slip: null })

/** Стенд раздела: терминал, задания и состояние, которое переживает смену вкладки и обновление страницы. */
export function createBench<S>(config: BenchConfig<S>): Bench<S> {
  const key = benchKey(config.place)
  const def = (id: WorkId) => config.defs.find((item) => item.id === id)
  type Kept = Pick<BenchState<S>, 'state' | 'screen' | 'typed' | 'active' | 'closed' | 'tab'>
  const clean = (): Kept & Pick<BenchState<S>, 'draft' | 'editor'> => ({ state: config.free(), screen: [], typed: [], draft: '', editor: null, active: null, closed: null, tab: 'learn' })
  const kept = readSession<Kept | null>(key, null)
  // Задание могли переименовать между запусками: тогда память не подходит.
  const usable = kept && (!kept.active || def(kept.active.id)) ? kept : null

  const store = create<BenchState<S>>()((set, get) => {
    let nextId = Math.max(0, ...(usable?.screen ?? []).map((item) => item.id)) + 1
    const item = (kind: ScreenItem['kind'], text: string, prompt?: string): ScreenItem => ({ id: nextId++, kind, text, prompt })

    /** Новое состояние стенда: проверить шаг и записать на экран. */
    const settle = (state: S, added: ScreenItem[], ran: Ran | null, extra: Partial<BenchState<S>> = {}) => {
      const now = get()
      const screen = extra.screen ?? now.screen
      // Нечего добавить - экран тот же самый: иначе от каждой секунды кластера терминал прыгал бы к последней строке.
      const patch: Partial<BenchState<S>> = { state, screen: added.length > 0 ? [...screen, ...added].slice(-SCREEN) : screen }
      const active = now.active && { ...now.active, ran: ran ? [...now.active.ran, ran] : now.active.ran }
      const work = active && def(active.id)
      if (active && work) {
        const next = advance(work, active, state)
        patch.active = next.done ? null : next.active
        if (next.done) {
          patch.closed = { id: active.id, gaveUp: false }
          useApp.getState().finishDevWork(active.id)
        }
      }
      set({ ...extra, ...patch })
    }

    const show = (line: string, result: RunResult<S>, prompt: string) => {
      const added = [item('in', line, prompt)]
      if (result.out) added.push(item('out', result.out.replace(/\n$/, '')))
      const extra: Partial<BenchState<S>> = { draft: '', editor: result.edit ?? null }
      if (result.clear) extra.screen = []
      settle(result.state, result.clear ? [] : added, { line, out: plain(result.out), code: result.code }, extra)
    }

    return {
      ...clean(),
      ...usable,
      enter: (line) => {
        const { state, typed } = get()
        const prompt = config.prompt(state)
        const text = line.trim()
        if (!text) return set((now) => ({ draft: '', screen: [...now.screen, item('in', '', prompt)].slice(-SCREEN) }))
        if (typed.at(-1) !== text) set({ typed: [...typed, text].slice(-TYPED) })
        show(text, config.run(state, text), prompt)
      },
      setDraft: (draft) => set({ draft }),
      act: (change, note) => {
        const state = change(get().state)
        settle(state, note ? [item('note', note)] : [], null)
      },
      saveFile: (text) => {
        const { editor, state } = get()
        if (!editor || !config.save) return
        const result = config.save(state, editor.path, text, editor.as)
        settle(result.state, result.out ? [item('out', result.out)] : [], null, { editor: null })
      },
      closeEditor: () => set({ editor: null }),
      begin: (id) => {
        const work = def(id)
        if (!work) return
        const state = work.start()
        set({ state, screen: [], draft: '', editor: null, closed: null, tab: work.kind, active: fresh(id, state) })
      },
      openHint: () => set((now) => (now.active ? { active: { ...now.active, hints: now.active.hints + 1 } } : now)),
      finish: (gaveUp) => {
        const { active } = get()
        if (!active) return
        if (!gaveUp) useApp.getState().finishDevWork(active.id)
        set({ active: null, closed: { id: active.id, gaveUp } })
      },
      // Стенд остаётся как есть: можно доделать начатое уже без подсказок.
      leave: () => set({ active: null, closed: null }),
      setTab: (tab) => set({ tab }),
    }
  })

  // Пишем с задержкой: кластер меняется каждую секунду, и сохранять каждый миг незачем.
  let timer: ReturnType<typeof setTimeout> | undefined
  store.subscribe(({ state, screen, typed, active, closed, tab }) => {
    clearTimeout(timer)
    timer = setTimeout(() => writeSession(key, { state, screen, typed, active, closed, tab } satisfies Kept), 400)
  })
  registerBench(() => store.setState(clean()))

  return Object.assign(store, { config, def })
}

/** Пройти действия без экрана: так тесты прогоняют задания. */
export function play<S>(config: BenchConfig<S>, state: S, moves: Move[]): { state: S; ran: Ran[] } {
  const ran: Ran[] = []
  let now = state
  for (const move of moves) {
    if (typeof move === 'string') {
      const result = config.run(now, move)
      ran.push({ line: move, out: plain(result.out), code: result.code })
      now = result.state
    } else {
      if (!config.save) throw new Error('у этого стенда нет редактора')
      now = config.save(now, move.write, move.text, move.as).state
    }
  }
  return { state: now, ran }
}
