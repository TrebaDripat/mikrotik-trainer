import { describe, expect, it } from 'vitest'
import { build, FIRST_VERSIONS, isFast, isSlim, type Build, type Change } from './build'
import { buildLog, command, runLog } from './log'
import { dockerfile, FIRST_RECIPE, moved, setBase, setOrder, setStages, type Recipe, type StepId } from './recipe'
import { explain, extras } from './texts'

/** Вчера образ уже собирали по первому Dockerfile. */
const yesterday = build(FIRST_RECIPE, 'none', FIRST_VERSIONS, [])
const next = (recipe: Recipe, change: Change, last: Build = yesterday) => build(recipe, change, last.versions, last.cache)
const state = (last: Build, id: StepId | 'from') => last.steps.findLast((step) => step.id === id)!.state
const order = (...image: StepId[]) => setOrder(FIRST_RECIPE, 'image', image)
const GOOD = order('workdir', 'list', 'pip', 'code', 'cmd')
const text = (last: Build) => buildLog(last).map((line) => line.text).join('\n')

describe('кэш слоёв', () => {
  it('ничего не меняли: все слои готовые, сборка меньше секунды', () => {
    const again = next(FIRST_RECIPE, 'none')
    expect(again.steps.filter((step) => step.state === 'built')).toEqual([])
    expect(again.seconds).toBeLessThan(1)
  })

  it('код выше библиотек: правка одной строки ставит их заново', () => {
    const slow = next(FIRST_RECIPE, 'code')
    expect([state(slow, 'workdir'), state(slow, 'code'), state(slow, 'pip')]).toEqual(['cached', 'built', 'built'])
    expect(slow.steps.find((step) => step.id === 'pip')!.why).toBe('above')
    expect(slow.seconds).toBeGreaterThan(30)
    expect(isFast(slow)).toBe(false)
    expect(explain(slow)).toContain('стоит выше `pip install`')
  })

  it('после перестановки первая сборка ещё долгая, а вторая уже быстрая', () => {
    const first = next(GOOD, 'code')
    expect(first.seconds).toBeGreaterThan(30)
    expect(explain(first)).toContain('Собери ещё раз')
    const second = next(GOOD, 'code', first)
    expect([state(second, 'pip'), state(second, 'code')]).toEqual(['cached', 'built'])
    expect(second.seconds).toBeLessThan(5)
    expect(isFast(second)).toBe(true)
  })

  it('новая библиотека в списке ставит их заново даже при верном порядке', () => {
    const warm = next(GOOD, 'none')
    const last = next(GOOD, 'list', warm)
    expect([state(last, 'list'), state(last, 'pip')]).toEqual(['built', 'built'])
    expect(explain(last)).toContain('Так и должно быть')
  })

  it('свежая основа пересобирает всё и качается только по просьбе', () => {
    const last = next(GOOD, 'base', next(GOOD, 'none'))
    expect(last.steps.filter((step) => step.state === 'cached')).toEqual([])
    expect(command(last)).toContain('--pull')
    expect(command(next(GOOD, 'code'))).not.toContain('--pull')
  })

  it('отдельный этап сам по себе порядок не чинит', () => {
    const recipe = setStages(FIRST_RECIPE, true)
    expect(recipe.build).toEqual(['workdir', 'code', 'list', 'pip'])
    expect(isFast(next(recipe, 'code', next(recipe, 'none')))).toBe(false)
    const fixed = setOrder(recipe, 'build', ['workdir', 'list', 'pip', 'code'])
    const quick = next(fixed, 'code', next(fixed, 'none'))
    expect(isFast(quick)).toBe(true)
    // Второй этап сверяет сами файлы, а библиотеки не изменились.
    expect(state(quick, 'deps')).toBe('cached')
  })
})

describe('неверный порядок', () => {
  it('pip раньше списка: настоящая ошибка pip и номер строки', () => {
    const recipe = order('workdir', 'pip', 'list', 'code', 'cmd')
    const last = next(recipe, 'code')
    expect(last.fault).toBe('list')
    expect(last.run).toBeNull()
    expect(text(last)).toContain("ERROR: Could not open requirements file: [Errno 2] No such file or directory: 'requirements.txt'")
    expect(text(last)).toContain('   3 | >>> RUN pip install --no-cache-dir -r requirements.txt')
    expect(text(last)).toContain('did not complete successfully: exit code: 1')
    // То, что успело собраться до ошибки, в кэше осталось.
    expect(state(next(recipe, 'none', last), 'workdir')).toBe('cached')
  })

  it('список лёг не в ту папку', () => {
    const recipe = order('list', 'workdir', 'pip', 'code', 'cmd')
    const last = next(recipe, 'none')
    expect(last.fault).toBe('folder')
    expect(explain(last)).toContain('`WORKDIR`')
  })

  it('код привёз список с собой: pip под ним работает и без отдельной строки', () => {
    expect(next(order('workdir', 'code', 'pip', 'list', 'cmd'), 'none').fault).toBeNull()
  })

  it('код мимо папки: образ собран, а программа не запускается, и целью это не считается', () => {
    const recipe = order('list', 'pip', 'code', 'workdir', 'cmd')
    const last = next(recipe, 'code', next(recipe, 'none'))
    expect(last.fault).toBeNull()
    expect(last.seconds).toBeLessThan(5)
    expect(isFast(last)).toBe(false)
    expect(runLog(last).at(-1)!.text).toBe("python: can't open file '/app/app.py': [Errno 2] No such file or directory")
  })
})

describe('размер образа', () => {
  const all = (recipe: Recipe) => next(recipe, 'none')
  const slim = setBase(FIRST_RECIPE, 'slim')

  it('в slim появляется строка с компилятором, и без неё сборка падает', () => {
    expect(dockerfile(slim)[2]).toContain('apt-get install -y gcc')
    const late = setOrder(slim, 'image', ['workdir', 'list', 'pip', 'gcc', 'code', 'cmd'])
    expect(all(late).fault).toBe('gcc')
    expect(text(all(late))).toContain("error: command 'gcc' failed: No such file or directory")
  })

  it('меньше 200 МБ выходит, только когда убрано всё лишнее', () => {
    const recipe = (base: 'full' | 'slim', twoStages: boolean, ignore: boolean): Recipe => ({ ...setStages(setBase(FIRST_RECIPE, base), twoStages), ignore })
    const small = [true, false].flatMap((two) => [true, false].flatMap((ignore) => (['full', 'slim'] as const).map((base) => recipe(base, two, ignore)))).filter((item) => isSlim(all(item)))
    expect(small).toEqual([recipe('slim', true, true)])
    expect(extras(all(small[0]!))).toEqual([])
  })

  it('каждый переключатель убирает своё лишнее', () => {
    const heavy = all(FIRST_RECIPE)
    expect(extras(heavy).map((item) => item.text).join()).toContain('.git')
    expect(all({ ...FIRST_RECIPE, ignore: true }).size).toBeLessThan(heavy.size)
    expect(all(slim).size).toBeLessThan(heavy.size)
    expect(extras(all(slim)).some((item) => item.text.includes('компилятор'))).toBe(true)
  })
})

it('строка двигается на одно место и не выходит за край', () => {
  expect(moved(['workdir', 'code', 'list'], 'code', 1)).toEqual(['workdir', 'list', 'code'])
  expect(moved(['workdir', 'code'], 'code', 1)).toEqual(['workdir', 'code'])
})

it('переключатель этапов возвращает тот же порядок', () => {
  expect(setStages(setStages(FIRST_RECIPE, true), false)).toEqual({ ...FIRST_RECIPE, image: ['workdir', 'code', 'list', 'pip', 'cmd'] })
  expect(setStages(setStages(GOOD, true), false).image).toEqual(GOOD.image)
})
