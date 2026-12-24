import { describe, expect, it } from 'vitest'
import { LINE, nginxError, PATH, runAll, START, told, touchByHand } from './logic'

const after = (runs: number) => Array.from({ length: runs - 1 }).reduce<typeof START>((bench) => runAll(bench), START)
const count = (file: string[]) => file.filter((line) => line === LINE).length

describe('два способа поправить файл', () => {
  it('после первого запуска файлы одинаковые', () => {
    expect(START.shell).toEqual(START.lineinfile)
    expect(START.shell.answers).toEqual(['changed'])
    expect(nginxError(START.shell.file)).toBeNull()
  })

  it('shell дописывает строку каждый раз и каждый раз говорит changed', () => {
    const { shell } = after(3)
    expect(count(shell.file)).toBe(3)
    expect(shell.answers).toEqual(['changed', 'changed', 'changed'])
    expect(nginxError(shell.file)).toBe(`[emerg] "client_max_body_size" directive is duplicate in ${PATH}:3`)
  })

  it('lineinfile меняет один раз, дальше отвечает ok', () => {
    const { lineinfile } = after(3)
    expect(count(lineinfile.file)).toBe(1)
    expect(lineinfile.answers).toEqual(['changed', 'ok', 'ok'])
    expect(nginxError(lineinfile.file)).toBeNull()
  })

  it('после ручной правки lineinfile возвращает строку на место, а shell плодит вторую', () => {
    const { shell, lineinfile } = runAll(touchByHand(after(2)))
    expect(lineinfile.file).toEqual(START.lineinfile.file)
    expect(lineinfile.answers.at(-1)).toBe('changed')
    expect(shell.file.filter((line) => line.startsWith('client_max_body_size'))).toEqual(['client_max_body_size 1m;', LINE])
    expect(nginxError(shell.file)).not.toBeNull()
  })

  it('слова под картинкой считают строки верно', () => {
    expect(told(after(4))).toContain('строк уже 4')
    expect(told(touchByHand(START))).toContain('Запусти плейбук')
  })
})
