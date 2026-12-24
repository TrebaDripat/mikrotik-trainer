import { describe, expect, it } from 'vitest'
import { runLine, shopServer, text, withFiles } from '@/core/shell'
import { plain } from '@/shared/bench/ansi'
import { commandLine, flow, LOG, said, STAGES } from './logic'

const texts = (count: number, noSort = false) => flow(count, noSort).map((row) => row.text)

describe('труба по журналу', () => {
  it('на каждом шаге течёт то же, что ответит учебный терминал', () => {
    const server = withFiles(shopServer(), { '/home/deploy/access.log': text(`${LOG.join('\n')}\n`, { owner: 'deploy' }) })
    for (const noSort of [false, true])
      for (let count = 1; count <= STAGES.length; count++) {
        const line = commandLine(count, noSort)
        expect(texts(count, noSort).join('\n'), line).toBe(plain(runLine(server, line).out).trimEnd())
      }
  })

  it('grep отбрасывает, sort ничего не теряет', () => {
    expect([texts(1).length, texts(2).length, texts(4).length]).toEqual([12, 8, 8])
    expect([...texts(3)].sort()).toEqual(texts(4))
  })

  it('в конце видно, кому ошибка доставалась чаще', () => {
    expect(texts(7).map((line) => line.trim())).toEqual(['4 203.0.113.7', '2 198.51.100.9'])
  })

  it('без sort один адрес попадает в ответ несколько раз, и картинка об этом говорит', () => {
    const split = texts(5, true).filter((line) => line.endsWith(' 203.0.113.7'))
    expect(split.map((line) => parseInt(line, 10))).toEqual([1, 1, 2])
    expect(said(5, true)).toContain('в трёх строках')
    expect(texts(7, true).map((line) => line.trim())).toEqual(['2 203.0.113.7', '1 203.0.113.7'])
  })
})
