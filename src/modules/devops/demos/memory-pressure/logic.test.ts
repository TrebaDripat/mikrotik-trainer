import { describe, expect, it } from 'vitest'
import { runLine, shopServer } from '@/core/shell'
import { availableOf, freeOf, kernelLine, launch, mebi, OFFERS, START, stop, told, TOTAL, usedOf, type Memory } from './logic'

const [report, build, photos] = OFFERS as [(typeof OFFERS)[number], (typeof OFFERS)[number], (typeof OFFERS)[number]]
const run = (...offers: (typeof OFFERS)[number][]) => offers.reduce<Memory>(launch, START)
const guests = (memory: Memory) => memory.progs.filter((prog) => prog.guest).map((prog) => prog.title)

describe('память сервера', () => {
  it('занято столько же, сколько показывает учебный сервер', () => {
    const [, line = ''] = runLine(shopServer(), 'free -m').out.split('\n')
    const [, total, used, , , , available] = line.split(/\s+/)
    expect([TOTAL, usedOf(START), availableOf(START)].map(String)).toEqual([total, used, available])
  })

  it('свободного мало, а доступного много: программу пускают за счёт кэша', () => {
    expect(freeOf(START)).toBeLessThan(300)
    const after = run(report)
    expect(after.event).toMatchObject({ kind: 'launched' })
    expect(after.cache).toBeLessThan(START.cache)
    expect(after.cache + freeOf(after)).toBe(availableOf(after))
    expect(guests(after)).toEqual([report.title])
  })

  it('кэш кончился - ядро убивает самую большую, а не последнюю', () => {
    const full = run(report, build, photos)
    expect(full.event.kind).toBe('launched')
    expect(told(full)).toContain('с диска')
    const after = launch(full, report)
    expect(after.event).toMatchObject({ kind: 'killed', asked: report.title, victim: { title: build.title }, self: false })
    expect(guests(after)).toEqual([report.title, photos.title, report.title])
  })

  it('если больше всех просит новенькая, умирает она сама', () => {
    const after = launch(run(photos, report, photos), build)
    expect(after.event).toMatchObject({ kind: 'killed', self: true })
    expect(guests(after)).toEqual([photos.title, report.title, photos.title])
  })

  it('сколько ни запускай, память не переполняется, а магазин цел', () => {
    let memory = START
    for (let step = 0; step < 40; step++) {
      memory = launch(memory, OFFERS[(step * 7) % 3]!)
      expect(freeOf(memory)).toBeGreaterThanOrEqual(0)
      expect(memory.cache).toBeGreaterThanOrEqual(0)
      expect(memory.progs.slice(0, 3)).toEqual(START.progs)
    }
  })

  it('остановленная возвращает всё, что занимала, и ответы читаются', () => {
    const after = run(report)
    expect(availableOf(stop(after, after.progs.at(-1)!.pid))).toBe(availableOf(START))
    expect([mebi(730), mebi(3185)]).toEqual(['730Mi', '3.1Gi'])
    expect(kernelLine({ pid: 2345, title: '', comm: 'node', mem: 1100 })).toMatch(/^kernel: Out of memory: Killed process 2345 \(node\) total-vm:\d+kB, anon-rss:1126400kB/)
  })
})
