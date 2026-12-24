import type { Build, Change, Reason, Step } from './build'
import { JUNK } from './build'
import type { StepId } from './recipe'
import { plural } from '@/shared/plural'

const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',')

export const sizeText = (mb: number) => (mb >= 1000 ? `${comma(mb / 1000, 2)} ГБ` : mb >= 1 || mb === 0 ? `${Math.round(mb)} МБ` : `${Math.round(mb * 1000)} кБ`)
export const timeText = (seconds: number) => (seconds < 60 ? `${comma(seconds, 1)} с` : `${Math.floor(seconds / 60)} мин ${Math.round(seconds % 60)} с`)

export const CHANGES: readonly { value: Change; label: string }[] = [
  { value: 'none', label: 'ничего' },
  { value: 'code', label: 'строка кода' },
  { value: 'list', label: 'список библиотек' },
  { value: 'base', label: 'базовый образ' },
]

/** Что лежит в слое, словами. */
export function layerName(step: Pick<Step, 'id' | 'line'>, ignore: boolean): string {
  if (step.id === 'from') return step.line.includes('slim') ? 'система и Python' : 'Python и компиляторы'
  if (step.id === 'code') return ignore ? 'код магазина' : 'код и лишние файлы'
  return NAMES[step.id]
}
const NAMES: Record<Exclude<StepId, 'code'>, string> = {
  workdir: 'пустая папка',
  gcc: 'компилятор',
  list: 'список библиотек',
  pip: 'библиотеки',
  deps: 'готовые библиотеки',
  cmd: 'что запускать',
}

export const reasonText = (why: Reason | null, id: Step['id']) => {
  if (why === 'above') return 'изменился слой выше'
  if (why === 'libs') return 'библиотеки новые'
  if (why === 'changed') return id === 'from' ? 'вышла свежая основа' : 'файлы изменились'
  return why && (id === 'from' ? 'такой основы ещё не было' : 'такого ещё не было')
}

const before = (steps: readonly StepId[], first: StepId, second: StepId) => steps.includes(first) && steps.indexOf(first) < steps.indexOf(second)

/** Почему сборка вышла такой: одна мысль о том, что только что случилось. */
export function explain(last: Build): string {
  const { recipe } = last
  if (last.fault === 'list') return '`pip install` стоит выше `COPY requirements.txt`, и файла со списком внутри ещё нет. Сначала положи список, потом ставь по нему.'
  if (last.fault === 'folder') return 'Список лёг в `/`, а `pip` ищет его в `/app`: между ними стоит `WORKDIR`. Сначала зайди в папку, потом клади в неё файлы.'
  if (last.fault === 'gcc') return 'Одна из библиотек собирается из исходников, а в `slim` нет компилятора. Строка с `gcc` должна стоять выше `pip install`.'
  if (last.run && !last.run.ok) return 'Образ собрался, а программа не запустилась. `COPY . .` стоит выше `WORKDIR`, поэтому код лёг в `/`, а ищут его в `/app`.'

  const libs = last.steps.find((step) => step.id === 'pip')!
  const first = last.steps.find((step) => step.state === 'built')
  const codeFirst = before(recipe.twoStages ? recipe.build : recipe.image, 'code', 'pip')
  if (!first) return 'Ни строки, ни файлы не изменились. Все слои взяты готовыми, заново не собран ни один.'
  if (last.change === 'base') return 'Обновилась основа, а на ней стоит всё остальное, поэтому образ собран заново целиком. Зато внутри свежие заплатки.'
  if (libs.state === 'cached') {
    if (last.change === 'code') return `Библиотеки взяты готовыми: их слой стоит выше кода, и правка его не задела. Заново скопирован только код${recipe.ignore ? '.' : ', а с ним лишние `.git` и `.venv`.'}`
    return 'Рецепт другой, но строка с библиотеками и всё, что выше неё, остались прежними. Их слои взяты готовыми.'
  }
  if (libs.why === 'above' && first.why === 'changed' && last.change === 'code') return 'Изменилась одна строка кода, но `COPY . .` стоит выше `pip install`. Слой с кодом новый, значит, всё под ним собирается заново, и библиотеки тоже.'
  if (last.change === 'list' && first.why === 'changed') return 'В списке новая библиотека, поэтому `pip install` выполнен заново. Так и должно быть: список меняют раз в неделю, а код по многу раз в день.'
  if (codeFirst) return 'Таких слоёв Docker ещё не видел, поэтому собрал их с нуля. И осторожно: `COPY . .` всё ещё стоит выше `pip install`.'
  return 'Таких слоёв Docker ещё не видел, поэтому один раз собрал их с нуля. Собери ещё раз: станет видно, что дала перемена.'
}

/** Что в образе лишнее: каждая строка объясняет, откуда оно и чем убирается. */
export function extras(last: Build): { size: number; text: string }[] {
  if (last.fault) return []
  const image = last.steps.filter((step) => step.stage === 'image')
  const from = image.find((step) => step.id === 'from')!
  return [
    { size: from.size - from.useful, text: 'инструменты из полной основы' },
    { size: image.find((step) => step.id === 'gcc')?.size ?? 0, text: 'компилятор, нужный только при сборке' },
    { size: last.recipe.ignore ? 0 : JUNK, text: '`.git`, `.venv` и `.env` из папки проекта' },
  ].filter((item) => item.size > 0)
}

/** Что будет, если нажать «Собрать». Про будущую ошибку молчим: о ней честнее скажет сам Docker. */
export function forecast(next: Build, first: boolean): string {
  const layers = next.steps.filter((step) => step.state !== 'note')
  const fresh = layers.filter((step) => step.state !== 'cached').length
  const start = first ? `Этот образ уже собирали вчера.${next.change === 'code' ? ' С тех пор поправлена одна строка кода.' : ''} ` : ''
  if (fresh === 0) return `${start}Все слои готовы с прошлого раза, собирать почти нечего.`
  const what = fresh === layers.length ? 'Заново соберутся все слои до одного.' : `Заново соберётся ${fresh} ${plural(fresh, 'слой', 'слоя', 'слоёв')} из ${layers.length}, остальное возьмётся готовым.`
  return `${start}${what} Нажми «Собрать» и посмотри, сколько это займёт.`
}

export const GOAL_TEXT = {
  fast: {
    ask: 'Переставь строки так, чтобы после правки кода сборка шла быстрее 5 секунд.',
    won: 'Правка кода больше не трогает библиотеки. Собирают десятки раз в день, так что каждая минута здесь на счету.',
  },
  slim: {
    ask: 'Сделай образ меньше 200 МБ, и чтобы программа внутри запускалась.',
    won: 'Лёгкий образ быстрее доезжает до сервера, и дыр в нём меньше: ни компилятора, ни чужих файлов, ни `.env` с паролем.',
  },
} as const
