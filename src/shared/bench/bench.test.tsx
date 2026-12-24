import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { useApp } from '@/store'
import { createBench, did, saw, TerminalView, tokenize, WorkPanel, type BenchConfig, type Manual } from '.'
import { explainLine } from './explain'
import { resetBenches } from './registry'

/** Крошечный стенд: счётчик, который прибавляет, и файл, который пишут в редакторе. */
interface Toy {
  count: number
  file: string
}
const manuals: Record<string, Manual> = {
  add: { about: 'прибавляет', flags: { '-n': 'сколько', '-a': 'ещё', '-b': 'и ещё' }, takes: ['-n'], args: ['к чему'], sub: { twice: { about: 'дважды', flags: { '-q': 'тихо' } } } },
  show: { about: 'показывает' },
  sudo: { about: 'от имени главного' },
}
const config: BenchConfig<Toy> = {
  place: 'terminal',
  free: () => ({ count: 0, file: '' }),
  run: (state, line) => {
    if (line === 'clear') return { state, out: '', code: 0, clear: true }
    if (line === 'add') return { state: { ...state, count: state.count + 1 }, out: '', code: 0 }
    if (line === 'show') return { state, out: `всего ${state.count}\n`, code: 0 }
    if (line === 'nano a.txt') return { state, out: '', code: 0, edit: { path: '/a.txt', text: state.file, fresh: state.file === '' } }
    return { state, out: `${line}: command not found\n`, code: 127 }
  },
  prompt: () => 'я@стенд:~$',
  complete: (_, line) => ['add', 'show', 'shout'].filter((word) => word.startsWith(line)),
  save: (state, _, text) => ({ state: { ...state, file: text }, out: '', code: 0 }),
  manuals,
  defs: [
    {
      id: 'look-around',
      kind: 'learn',
      intro: 'вступление',
      start: () => ({ count: 0, file: '' }),
      steps: [
        { id: 'add', ask: 'Прибавь', why: 'зачем', commands: ['add'], done: ({ state, before }) => state.count > before.count, saw: 'Стало больше' },
        { id: 'show', ask: 'Покажи', why: 'зачем', commands: ['show'], done: saw('всего'), saw: 'Видно сколько', slip: ({ ran }) => (ran.length > 0 ? 'Не та команда' : null) },
        { id: 'write', ask: 'Запиши', why: 'зачем', commands: ['nano a.txt'], file: { path: '/a.txt', text: 'готово' }, done: ({ state }) => state.file === 'готово', saw: 'Записано' },
      ],
      outro: ['запомни'],
    },
    {
      id: 'bad-gateway',
      kind: 'fix',
      start: () => ({ count: -1, file: '' }),
      known: ['известно'],
      checks: [{ text: 'Счёт не отрицательный', ok: ({ count }) => count >= 0 }],
      careless: ({ count }) => (count > 1 ? 'Перестарались' : null),
      hints: ['первая', 'вторая', 'третья'],
      debrief: { cause: 'причина', path: ['шаг'], prevent: 'впредь', lesson: 'proxy' },
      solution: ['add'],
    },
  ],
}

let useBench: ReturnType<typeof createBench<Toy>>
const bench = () => useBench.getState()
beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
  useBench = createBench(config)
})

describe('разбор строки', () => {
  it('слова, кавычки, знаки и вложенная команда', () => {
    const words = (line: string) => tokenize(line).tokens.map((token) => (token.kind === 'op' ? token.text : token.raw))
    expect(words(`grep "a b" file.txt | sort -nr>out 2>&1`)).toEqual(['grep', '"a b"', 'file.txt', '|', 'sort', '-nr', '>', 'out', '2>&1'])
    expect(words('echo $(date +%F | tr - .) && ls')).toEqual(['echo', '$(date +%F | tr - .)', '&&', 'ls'])
    expect(words('ls # это пояснение')).toEqual(['ls'])
    expect(tokenize('echo "незакрыто').error).toBe('"')
  })

  it('каждое слово объяснено: слитные ключи, значения, подкоманды, знаки', () => {
    const means = (line: string) => explainLine(line, manuals).map(({ text, means: meaning }) => `${text}=${meaning ?? ''}`)
    expect(means('sudo add -ab -n 5 всё | show > f')).toEqual(['sudo=от имени главного', 'add=прибавляет', '-a=ещё', '-b=и ещё', '-n=сколько', '5=значение этого ключа', 'всё=к чему', '|=отдать ответ следующей команде', 'show=показывает', '>=записать ответ в файл, старое сотрётся', 'f='])
    expect(means('add twice -q')).toEqual(['add=прибавляет', 'twice=дважды', '-q=тихо'])
    expect(explainLine('неизвестно что', manuals)).toEqual([])
    expect(means('./deploy.sh 1.5.0')).toEqual(['./deploy.sh=запустить этот файл', '1.5.0=что ему передать'])
    expect(means('nohup add всё &').slice(0, 2)).toEqual(['nohup=', 'add=прибавляет'])
  })
})

describe('задание по шагам', () => {
  it('идёт дальше, когда сделано дело, а не когда набраны буквы', () => {
    bench().begin('look-around')
    bench().enter('show')
    expect(bench().active).toMatchObject({ step: 0 })
    bench().enter('add')
    // Ответ show прошлого шага не считается: смотреть надо теперь.
    expect(bench().active).toMatchObject({ step: 1, saw: 'Стало больше', slip: null })
    bench().enter('add')
    expect(bench().active).toMatchObject({ step: 1, slip: 'Не та команда' })
    bench().enter('show')
    bench().enter('nano a.txt')
    expect(bench().editor).toMatchObject({ path: '/a.txt', fresh: true })
    bench().saveFile('готово')
    expect(bench()).toMatchObject({ active: null, closed: { id: 'look-around', gaveUp: false }, editor: null })
    expect(useApp.getState().worksDone).toEqual({ 'look-around': true })
  })

  it('переживает обновление страницы и сбрасывается вместе с прогрессом', async () => {
    bench().begin('look-around')
    bench().enter('add')
    await new Promise((done) => setTimeout(done, 450))
    useBench = createBench(config)
    expect(bench()).toMatchObject({ state: { count: 1 }, active: { id: 'look-around', step: 1 } })
    resetBenches()
    expect(bench()).toMatchObject({ state: { count: 0 }, active: null, screen: [] })
    expect(sessionStorage.length).toBe(0)
  })

  it('на экране: вставил команду щелчком, нажал Enter, увидел следующий шаг', async () => {
    const user = userEvent.setup()
    render(
      <>
        <WorkPanel useBench={useBench} />
        <TerminalView useBench={useBench} title="стенд" />
      </>,
    )
    await user.click(screen.getByRole('button', { name: 'Начать: Осмотреться на сервере' }))
    await user.click(screen.getByRole('button', { name: /^add/ }))
    const line = screen.getByRole('textbox', { name: /строка ввода/ })
    expect(line).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('heading', { name: 'Покажи' })).toBeInTheDocument()
    expect(screen.getByText('Стало больше')).toBeInTheDocument()
    // Tab дополняет слово, пока оно одно, а на пустой строке уводит дальше по странице.
    await user.type(line, 'ad')
    fireEvent.keyDown(line, { key: 'Tab' })
    expect(line).toHaveValue('add ')
    await user.clear(line)
    await user.keyboard('{ArrowUp}')
    expect(line).toHaveValue('add')
  })
})

it('время идёт, а экран терминала остаётся тем же: прокрутка не прыгает', () => {
  bench().enter('show')
  const { screen: before } = bench()
  bench().act((state) => ({ ...state, count: 5 }))
  expect(bench().state.count).toBe(5)
  expect(bench().screen).toBe(before)
})

describe('поломка', () => {
  it('закрывается, только когда проходят проверки и ремонт не навредил', async () => {
    const user = userEvent.setup()
    render(<WorkPanel useBench={useBench} />)
    act(() => bench().begin('bad-gateway'))
    const panel = () => within(screen.getByRole('region', { name: 'Поломка' }))
    expect(panel().getByLabelText('Не работает')).toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Подсказка' }))
    expect(panel().getByText('первая')).toBeInTheDocument()
    act(() => bench().enter('add'))
    expect(panel().getByLabelText('Работает')).toBeInTheDocument()
    act(() => bench().enter('add'))
    act(() => bench().enter('add'))
    expect(panel().getByText(/Перестарались/)).toBeInTheDocument()
    expect(panel().queryByRole('button', { name: 'Закрыть поломку' })).toBeNull()
    act(() => bench().act((state) => ({ ...state, count: 1 }), 'убавили'))
    await user.click(panel().getByRole('button', { name: 'Закрыть поломку' }))
    expect(screen.getByRole('region', { name: 'Разбор поломки' })).toHaveTextContent('причина')
    expect(useApp.getState().worksDone).toEqual({ 'bad-gateway': true })
  })

  it('сдаться можно, но засчитано не будет', () => {
    bench().begin('bad-gateway')
    bench().finish(true)
    expect(bench().closed).toEqual({ id: 'bad-gateway', gaveUp: true })
    expect(useApp.getState().worksDone).toEqual({})
  })
})

it('просьба урока начать задание выполняется, когда раздел открылся', () => {
  useApp.getState().requestDevWork('look-around')
  render(<WorkPanel useBench={useBench} />)
  expect(bench().active?.id).toBe('look-around')
  expect(useApp.getState().pendingDevWork).toBeNull()
  expect(did(/add/)({ state: null, before: null, ran: [{ line: 'add', out: '', code: 0 }] })).toBe(true)
})
