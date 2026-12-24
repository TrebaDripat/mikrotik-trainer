/** Dockerfile стенда: какие в нём строки и как переключатели его меняют. */
export type StepId = 'workdir' | 'gcc' | 'list' | 'pip' | 'code' | 'deps' | 'cmd'
export type StageId = 'build' | 'image'
export type Base = 'full' | 'slim'

export interface Recipe {
  /** Основа того образа, который поедет на сервер. */
  base: Base
  twoStages: boolean
  /** Рядом лежит .dockerignore. */
  ignore: boolean
  /** Строки под FROM по порядку: отдельный этап сборки (пусто, если этап один) и сам образ. */
  build: StepId[]
  image: StepId[]
}

export const TAG: Record<Base, string> = { full: 'python:3.14', slim: 'python:3.14-slim' }

/** Так Dockerfile пишут в первый раз: сначала положить всё, потом разбираться. */
export const FIRST_RECIPE: Recipe = { base: 'full', twoStages: false, ignore: false, build: [], image: ['workdir', 'code', 'list', 'pip', 'cmd'] }

const LINES: Record<StepId, string> = {
  workdir: 'WORKDIR /app',
  gcc: 'RUN apt-get update && apt-get install -y gcc',
  list: 'COPY requirements.txt .',
  pip: 'RUN pip install --no-cache-dir -r requirements.txt',
  code: 'COPY . .',
  deps: 'COPY --from=build /deps /usr/local',
  cmd: 'CMD ["python", "app.py"]',
}
/** В отдельном этапе библиотеки ставят в свою папку: из неё их и заберёт второй этап. */
export const lineOf = (id: StepId, stage: StageId) => (id === 'pip' && stage === 'build' ? 'RUN pip install --no-cache-dir --prefix=/deps -r requirements.txt' : LINES[id])

export interface Stage {
  id: StageId
  base: Base
  from: string
  steps: StepId[]
}

/** Этапы сверху вниз. Собирают всегда на полной основе: компилятор там уже есть. */
export function stagesOf(recipe: Recipe): Stage[] {
  const image: Stage = { id: 'image', base: recipe.base, from: `FROM ${TAG[recipe.base]}`, steps: recipe.image }
  return recipe.twoStages ? [{ id: 'build', base: 'full', from: `FROM ${TAG.full} AS build`, steps: recipe.build }, image] : [image]
}

export const dockerfile = (recipe: Recipe) => stagesOf(recipe).flatMap((stage) => [stage.from, ...stage.steps.map((id) => lineOf(id, stage.id))])

/** В slim компилятора нет, поэтому у сборки в один этап появляется строка, которая его ставит. */
function withCompiler(steps: StepId[], base: Base): StepId[] {
  const rest = steps.filter((id) => id !== 'gcc')
  return base === 'slim' ? [...rest.slice(0, 1), 'gcc', ...rest.slice(1)] : rest
}

export const setBase = (recipe: Recipe, base: Base): Recipe => ({ ...recipe, base, image: recipe.twoStages ? recipe.image : withCompiler(recipe.image, base) })

/** Порядок строк переживает переключатель: код, который стоял выше библиотек, там и останется. */
export function setStages(recipe: Recipe, twoStages: boolean): Recipe {
  if (twoStages === recipe.twoStages) return recipe
  if (!twoStages) {
    const code: StepId[] = recipe.build.includes('code') ? [] : ['code']
    return { ...recipe, twoStages, build: [], image: withCompiler([...recipe.build, ...code, 'cmd'], recipe.base) }
  }
  const codeFirst = recipe.image.indexOf('code') < recipe.image.indexOf('pip')
  const build = recipe.image.filter((id) => id === 'workdir' || id === 'list' || id === 'pip' || (id === 'code' && codeFirst))
  return { ...recipe, twoStages, build, image: ['workdir', 'deps', 'code', 'cmd'] }
}

export const setOrder = (recipe: Recipe, stage: StageId, steps: StepId[]): Recipe => ({ ...recipe, [stage]: steps })

/** Строка поднимается (-1) или опускается (1) на одно место. */
export function moved(steps: StepId[], id: StepId, by: -1 | 1): StepId[] {
  const from = steps.indexOf(id)
  const to = from + by
  if (from < 0 || to < 0 || to >= steps.length) return steps
  const next = [...steps]
  next[from] = next[to]!
  next[to] = id
  return next
}
