import { describe, expect, it } from 'vitest'
import { termById } from '@/shared/glossary'
import { workInfo, worksIn } from '@/shared/devops/works'
import { advance, fixState, play, type Active } from './createBench'
import { explainLine } from './explain'
import type { BenchConfig } from './types'

const TYPO: [RegExp, string][] = [
  [/ - /, 'дефис вместо тире'],
  [/ {2,}/, 'двойной пробел'],
  [/\p{Extended_Pictographic}/u, 'эмодзи'],
]

/** Все тексты задания, кроме строк, которые печатаются как есть. */
function texts(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, item]) => (['id', 'kind', 'lesson', 'commands', 'file', 'solution', 'start'].includes(key) ? [] : texts(item, `${path}.${key}`)))
}

/** Общие правила для заданий любого стенда: их проходят, они засчитываются, и текст набран верно. */
export function testWorks<S>(config: BenchConfig<S>) {
  it('у каждого задания раздела есть описание, а у описания - задание', () => {
    expect(config.defs.map((def) => def.id).sort()).toEqual(worksIn(config.place).map((work) => work.id).sort())
  })

  describe.each(config.defs.map((def) => [def.id, def] as const))('%s', (_, def) => {
    it('вид совпадает с оглавлением, тексты набраны по правилам', () => {
      expect(def.kind).toBe(workInfo(def.id).kind)
      const all = texts(def)
      for (const [rule, name] of TYPO) expect(all.filter(([, text]) => rule.test(text)).map(([path, text]) => `${name} ${path}: ${text}`)).toEqual([])
      const prose = all.map(([path, text]) => [path, text.replace(/`[^`]*`/g, '')] as const)
      expect(prose.filter(([, text]) => /"|!/.test(text)).map(([path, text]) => `прямые кавычки или восклицание ${path}: ${text}`)).toEqual([])
      expect(all.filter(([, text]) => (text.split('`').length - 1) % 2 === 1).map(([path]) => path), 'непарная обратная кавычка').toEqual([])
      expect(all.flatMap(([, text]) => [...text.matchAll(/\[\[([^\]|]+)/g)].map((match) => match[1]!)).filter((term) => !termById(term)), 'нет в словаре').toEqual([])
    })

    it('состояние переживает JSON', () => {
      const state = def.start()
      expect(JSON.parse(JSON.stringify(state))).toEqual(state)
    })

    if (def.kind === 'learn') {
      it('проходится командами-подсказками, и ни один шаг не засчитан заранее', () => {
        let state = def.start()
        let active: Active<S> = { id: def.id, step: 0, ran: [], before: state, start: state, hints: 0, saw: null, slip: null }
        for (const [index, step] of def.steps.entries()) {
          expect(active.step, `шаг ${step.id} уже засчитан`).toBe(index)
          const moves = [...(step.commands ?? [])]
          const { state: next, ran } = play(config, state, step.file ? [{ write: step.file.path, text: step.file.text, as: 'root' }, ...moves.filter((line) => !/\b(nano|vim)\b/.test(line))] : moves)
          state = next
          const done = advance(def, { ...active, ran }, state)
          expect(done.active.step, `шаг ${step.id} не засчитан после своих команд: ${ran.map((item) => `${item.line} -> ${item.out}`).join('\n')}`).toBe(index + 1)
          active = done.active
        }
      })

      it('каждая команда-подсказка разбирается по словам', () => {
        const lines = def.steps.flatMap((step) => step.commands ?? [])
        expect(lines.filter((line) => explainLine(line, config.manuals).length === 0)).toEqual([])
      })
    } else {
      it('сломано по-настоящему, эталонный ремонт чинит всё', () => {
        const start = def.start()
        expect(fixState(def, start, start).failed.length).toBeGreaterThan(0)
        const { state, ran } = play(config, start, def.solution)
        const after = fixState(def, state, start)
        expect(after.failed.map((check) => check.text), ran.map((item) => `${item.line} -> ${item.out}`).join('\n')).toEqual([])
        expect(after.careless).toBeNull()
      })
    }
  })
}
