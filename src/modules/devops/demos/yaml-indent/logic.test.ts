import { describe, expect, it } from 'vitest'
import { LINES, pathsOf, read, RIGHT, toJson, verdict } from './logic'

/** Файл, в котором одну строку сдвинули. line - номер с единицы. */
const moved = (line: number, indent: number) => RIGHT.map((right, at) => (at === line - 1 ? indent : right))
const json = (indents: readonly number[]) => {
  const reading = read(indents)
  return reading.ok ? JSON.parse(toJson(reading.root).map((line) => line.text).join('\n')) : reading.failure.message.join('\n')
}

// Ожидаемое в этих проверках снято с PyYAML 6.0.3.
describe('читатель YAML', () => {
  it('понимает файл, пока отступы на месте', () => {
    expect(json(RIGHT)).toEqual({ api: { version: '1.4.2', env: { DB_HOST: 'db', DB_PORT: 5432 }, servers: ['shop-1', 'shop-2'] } })
  })

  it('на одном лишнем пробеле останавливается теми же словами, что и настоящий', () => {
    expect(json(moved(5, 5))).toBe('mapping values are not allowed here\n  in "deploy.yaml", line 5, column 13')
    expect(json(moved(5, 3))).toBe("while parsing a block mapping\n  in \"deploy.yaml\", line 2, column 3\nexpected <block end>, but found '<block mapping start>'\n  in \"deploy.yaml\", line 5, column 4")
    expect(json(moved(8, 2))).toContain("expected <block end>, but found '-'")
  })

  it('на двух пробелах читает, но понимает другое', () => {
    expect(json(moved(5, 2))).toMatchObject({ api: { env: { DB_HOST: 'db' }, DB_PORT: 5432 } })
    expect(json(moved(6, 0))).toMatchObject({ api: { version: '1.4.2' }, servers: ['shop-1', 'shop-2'] })
    expect(json(moved(8, 6))).toMatchObject({ api: { servers: ['shop-1 - shop-2'] } })
    expect(json(moved(1, 2))).toMatchObject({ api: null, version: '1.4.2' })
  })

  it('число пробелов неважно, важно, кто с кем вровень', () => {
    expect(json([0, 4, 4, 7, 7, 4, 5, 5])).toEqual(json(RIGHT))
    expect(json([0, 2, 2, 4, 4, 2, 2, 2])).toEqual(json(RIGHT))
  })

  it('слова говорят то же, что и разбор', () => {
    for (const line of LINES.keys())
      for (let indent = 0; indent <= 8; indent++) {
        const indents = moved(line + 1, indent)
        const reading = read(indents)
        const { tone, text } = verdict(indents)
        expect(tone === 'broken', text).toBe(!reading.ok)
        if (reading.ok && tone === 'same') expect(json(indents)).toEqual(json(RIGHT))
      }
    expect(verdict(moved(5, 2)).text).toContain('`api.env.DB_PORT`')
    expect(pathsOf((read(moved(5, 2)) as { ok: true; root: never }).root).get(4)).toEqual(['api', 'DB_PORT'])
  })
})
