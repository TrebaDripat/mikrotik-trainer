import { SHOP } from '@/core/shell/shop'
import { lineOf, stagesOf, TAG, type Base, type Recipe, type StageId, type StepId } from './recipe'

/** Что поменяли перед сборкой. */
export type Change = 'none' | 'code' | 'list' | 'base'
/** Номер правки у каждого, кто может измениться. По нему кэш видит, что файлы уже другие. */
export type Versions = Record<'code' | 'list' | 'base', number>

/** Почему слой собран заново. */
export type Reason = 'changed' | 'above' | 'first' | 'libs'
export interface Step {
  stage: StageId
  id: StepId | 'from'
  /** Строка Dockerfile. */
  line: string
  /** note - слоя нет, строка только записана в образ. */
  state: 'cached' | 'built' | 'failed' | 'skipped' | 'note'
  why: Reason | null
  seconds: number
  /** Распакованный слой, МБ, и сколько из него нужно программе. */
  size: number
  useful: number
}

/** list - нет файла со списком, folder - он лежит в другой папке, gcc - нет компилятора. */
export type Fault = 'list' | 'folder' | 'gcc'
export interface Build {
  /** По какому Dockerfile собирали: после сборки его могли уже поменять. */
  recipe: Recipe
  change: Change
  steps: Step[]
  /** Подготовка до первой строки и запись образа после последней, секунды. */
  prepare: number
  save: number
  seconds: number
  size: number
  useful: number
  fault: Fault | null
  /** Чем ответила программа, когда образ запустили. Образа нет - нет и ответа. */
  run: { ok: boolean; text: string } | null
  versions: Versions
  cache: string[]
}

/**
 * Размеры основ - распакованные образы Python для amd64, округлены: slim 134 МБ, полный около 1,19 ГБ.
 * Остальные числа учебные, но того же порядка, что в жизни.
 */
export const SLIM = 134
const BASE_SIZE: Record<Base, number> = { full: 1190, slim: SLIM }
const PULL: Record<Base, number> = { full: 44, slim: 4.9 }
const LIBS = 61
const COMPILER = 210
const CODE = 0.05
/** .git, .venv и прочее, что лежит в папке проекта, но программе не нужно. */
export const JUNK = 180

/** Короткий отпечаток: кэш живёт в памяти вкладки, длинные ключи её бы забили. */
function hash(text: string): string {
  let value = 2166136261
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619)
  return (value >>> 0).toString(36)
}

const VERSION = SHOP.versions.next
const round = (value: number) => Math.round(value * 10) / 10

/**
 * Сборка так, как её делает Docker: строка берётся готовой, если такая же уже собиралась
 * поверх точно такого же слоя и с теми же файлами. Первый промах тянет за собой всё, что ниже.
 */
export function build(recipe: Recipe, change: Change, before: Versions, cache: readonly string[]): Build {
  const versions = change === 'none' ? before : { ...before, [change]: before[change] + 1 }
  const known = new Set(cache)
  const steps: Step[] = []
  // Поломку записывает вложенная функция: без явного типа компилятор решил бы, что здесь всегда null.
  let fault = null as Fault | null
  /** Отпечаток слоя с библиотеками: его содержимое забирает второй этап. */
  let libs = ''
  let hasProgram = false

  for (const stage of stagesOf(recipe)) {
    let above = false
    let parent = hash(`${TAG[stage.base]} ${versions.base}`)
    let folder = '/'
    const files = new Set<string>()
    const at = (name: string) => (folder === '/' ? `/${name}` : `${folder}/${name}`)

    const add = (id: Step['id'], line: string, layer: Pick<Step, 'seconds' | 'size' | 'useful'>, content = '') => {
      if (fault) {
        steps.push({ stage: stage.id, id, line, state: 'skipped', why: null, ...layer, seconds: 0 })
        return
      }
      if (id !== 'from') parent = hash(`${parent}|${line}|${content}`)
      const ready = known.has(parent)
      known.add(parent)
      const touched = (change === 'code' && id === 'code') || (change === 'list' && (id === 'list' || id === 'code')) || (change === 'base' && id === 'from')
      const why: Reason = above ? 'above' : touched ? 'changed' : id === 'deps' && steps.some((step) => step.id === 'pip' && step.state === 'built') ? 'libs' : 'first'
      steps.push({ stage: stage.id, id, line, state: ready ? 'cached' : 'built', why: ready ? null : why, ...layer, seconds: ready ? 0 : layer.seconds })
      if (!ready) above = true
    }
    const fail = (id: StepId, line: string, kind: Fault, seconds: number) => {
      fault = kind
      steps.push({ stage: stage.id, id, line, state: 'failed', why: null, seconds, size: 0, useful: 0 })
    }

    add('from', stage.from, { seconds: PULL[stage.base], size: BASE_SIZE[stage.base], useful: SLIM })
    for (const id of stage.steps) {
      const line = lineOf(id, stage.id)
      if (id === 'cmd') steps.push({ stage: stage.id, id, line, state: 'note', why: null, seconds: 0, size: 0, useful: 0 })
      else if (id === 'workdir') {
        add(id, line, { seconds: 0.1, size: 0, useful: 0 })
        folder = '/app'
      } else if (id === 'gcc') add(id, line, { seconds: 16, size: COMPILER, useful: 0 })
      else if (id === 'list') {
        add(id, line, { seconds: 0.1, size: 0, useful: 0 }, `list ${versions.list}`)
        files.add(at('requirements.txt'))
      } else if (id === 'code') {
        const size = recipe.ignore ? CODE : CODE + JUNK
        add(id, line, { seconds: recipe.ignore ? 0.1 : 0.9, size, useful: CODE }, `code ${versions.code} list ${versions.list} ${recipe.ignore ? 'only' : 'all'}`)
        files.add(at('requirements.txt')).add(at('app.py'))
      } else if (id === 'deps') {
        add(id, line, { seconds: 0.9, size: LIBS, useful: LIBS }, libs)
      } else if (!fault && !files.has(at('requirements.txt'))) fail(id, line, files.size > 0 ? 'folder' : 'list', 0.8)
      else if (!fault && stage.base === 'slim' && !steps.some((step) => step.stage === stage.id && step.id === 'gcc')) fail(id, line, 'gcc', 9.4)
      else {
        add(id, line, { seconds: 38, size: LIBS, useful: LIBS })
        libs = parent
      }
    }
    hasProgram = files.has(at('app.py'))
  }

  const image = steps.filter((step) => step.stage === 'image')
  const fresh = image.filter((step) => step.state === 'built' && step.id !== 'from').reduce((sum, step) => sum + step.size, 0)
  const prepare = 0.4
  const save = fault ? 0 : round(0.1 + fresh / 80)
  return {
    recipe,
    change,
    steps,
    prepare,
    save,
    seconds: round(prepare + save + steps.reduce((sum, step) => sum + step.seconds, 0)),
    size: fault ? 0 : image.reduce((sum, step) => sum + step.size, 0),
    useful: fault ? 0 : image.reduce((sum, step) => sum + step.useful, 0),
    fault,
    run: fault ? null : hasProgram ? { ok: true, text: `shop-api ${VERSION} слушает 0.0.0.0:${SHOP.ports.api}` } : { ok: false, text: "python: can't open file '/app/app.py': [Errno 2] No such file or directory" },
    versions,
    cache: [...known].slice(-160),
  }
}

export const FIRST_VERSIONS: Versions = { code: 1, list: 1, base: 1 }

/** Цели стенда: после правки кода быстро, а образ лёгкий. И в обоих случаях программа внутри должна запускаться. */
export const isFast = (last: Build) => last.change === 'code' && last.run?.ok === true && last.seconds < 5
export const isSlim = (last: Build) => last.run?.ok === true && last.size < 200
