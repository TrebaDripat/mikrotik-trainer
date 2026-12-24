import { describe, expect, it } from 'vitest'
import { runLine, shopServer } from '@/core/shell'
import { plain } from '@/shared/bench/ansi'
import { DEV_TERMS } from '@/shared/devops/glossary'
import { termById } from '@/shared/glossary'
import { lessonInfo } from '@/shared/lessons'
import { flat } from '../logic/diagnose'
import { lineOf, pieces } from '../logic/line'
import { CHECKLISTS } from './checklists'
import { COMMAND_CARDS, COMMAND_GROUPS } from './commands'
import { PAIRS } from './pairs'
import { SYMPTOM_GROUPS, SYMPTOMS } from './symptoms'
import { TABLES } from './tables'
import { PROGRAMS } from './types'

const unique = (items: readonly string[]) => expect(items.filter((item, index) => items.indexOf(item) !== index)).toEqual([])
/** Все строки с местом, где стоят: ошибка сразу показывает, что править. */
const strings = (value: unknown, path = ''): [path: string, text: string][] =>
  typeof value === 'string' ? [[path, value]] : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, item]) => strings(item, `${path}.${key}`)) : []
const CODE = /\.(run|screen|signs|words|name|id|lesson|work|program)(\.|$)|\.parts\.\d+\.0$/
const texts = [
  ...strings(COMMAND_GROUPS, 'команды'),
  ...strings(SYMPTOM_GROUPS, 'ошибки'),
  ...strings(PAIRS, 'пары'),
  ...strings(TABLES, 'таблицы'),
  ...strings(CHECKLISTS, 'чек-листы'),
]
const prose = texts.filter(([path]) => !CODE.test(path))
/** Без кода в обратных кавычках: к нему правила русского набора не относятся. */
const words = prose.map(([path, text]): [string, string] => [path, text.replace(/`[^`]*`/g, '`…`')])
const bad = (rule: RegExp, among = words) => among.filter(([, text]) => rule.test(text)).map(([path, text]) => `${path}: ${text}`)

const linesOf = (card: (typeof COMMAND_CARDS)[number]) => [card.run, ...(card.more ?? []).map((line) => line.run)]

describe('набор', () => {
  it('дел, ошибок, пар и списков столько, сколько обещано, и ни одно не повторяется', () => {
    expect(COMMAND_CARDS.length).toBeGreaterThanOrEqual(50)
    expect(COMMAND_CARDS.length).toBeLessThanOrEqual(70)
    expect(SYMPTOMS.length).toBeGreaterThanOrEqual(30)
    expect(SYMPTOMS.length).toBeLessThanOrEqual(40)
    expect(PAIRS.length).toBeGreaterThanOrEqual(19)
    expect(CHECKLISTS).toHaveLength(7)
    expect(TABLES).toHaveLength(6)
    for (const list of [COMMAND_CARDS, SYMPTOMS, PAIRS, CHECKLISTS, TABLES]) unique(list.map((item) => item.id))
    unique(COMMAND_CARDS.map((card) => card.task))
    unique(COMMAND_CARDS.map((card) => lineOf(card.run)))
    unique(SYMPTOMS.map((item) => item.name))
  })

  it('у каждой программы есть дела', () => {
    for (const { id, title } of PROGRAMS) expect(COMMAND_CARDS.filter((card) => card.program === id).length, title).toBeGreaterThan(0)
  })

  it('ссылки ведут в уроки этого направления, слова есть в словаре', () => {
    for (const { id, lesson } of [...COMMAND_CARDS, ...SYMPTOMS, ...PAIRS]) expect(lessonInfo(lesson)?.track, id).toBe('devops')
    const terms = prose.flatMap(([, text]) => [...text.matchAll(/\[\[([^\]|]+)/g)].map((match) => match[1]!))
    expect(terms.length).toBeGreaterThan(5)
    expect(terms.filter((id) => !termById(id))).toEqual([])
    expect(DEV_TERMS.filter((term) => lessonInfo(term.lesson)?.track !== 'devops')).toEqual([])
  })
})

describe('команды', () => {
  it.each(COMMAND_CARDS.map((card) => [card.id, card] as const))('%s: каждый ключ объяснён, и ничего лишнего', (_, card) => {
    const lines = linesOf(card).map((line) => lineOf(line))
    const known = card.parts.map(([word]) => word)
    // Ключ - слово с минуса вне кавычек; у --max-depth=1 объясняют имя.
    const flags = lines.flatMap((line) => line.replace(/'[^']*'|"[^"]*"/g, ' ').split(/\s+/)).filter((word) => /^--?[a-zA-Z]/.test(word))
    for (const flag of flags) {
      const name = flag.split('=')[0]!
      expect(known.some((word) => word.split(' ').some((part) => part.split('=')[0] === name)), `${card.id}: не объяснён ${name}`).toBe(true)
    }
    for (const word of known) expect(lines.some((line) => word.split(' ').every((part) => line.includes(part))), `${card.id}: в строках нет «${word}»`).toBe(true)
    expect(card.parts.length).toBeGreaterThan(0)
  })

  it('места для своего подписаны, а одинаковые имена не спорят внутри карточки', () => {
    for (const card of COMMAND_CARDS) {
      const slots = linesOf(card).flatMap(pieces).filter((piece) => typeof piece !== 'string')
      expect(slots.filter((slot) => !slot.name.trim() || !slot.value.trim()), card.id).toEqual([])
      for (const slot of slots) expect(slots.filter((other) => other.name === slot.name && other.value !== slot.value), `${card.id}: ${slot.name}`).toEqual([])
      expect(lineOf(linesOf(card).join('\n')), card.id).not.toMatch(/[«»]/)
    }
  })

  it('кнопка «В терминал» стоит только там, где учебный сервер отвечает по-настоящему', () => {
    const lines = [...COMMAND_CARDS.filter((card) => card.open).map((card) => card.run), ...SYMPTOMS.filter((item) => item.first.open).map((item) => item.first.run)].map((line) => lineOf(line))
    expect(lines.length).toBeGreaterThan(25)
    for (const line of lines) {
      const out = plain(runLine(shopServer(), line).out)
      // tail -f честно говорит, что ждал бы дальше: это не отказ.
      expect(out.replace(/тренажёр: .* ждал бы новых строк.*/, ''), line).not.toMatch(/тренажёр:|command not found|not found, but can be installed|syntax error/)
    }
  })
})

describe('ошибки', () => {
  it.each(SYMPTOMS.map((item) => [item.id, item] as const))('%s: заполнена целиком и узнаётся', (_, item) => {
    expect(item.causes.length).toBeGreaterThanOrEqual(2)
    expect(item.signs.length).toBeGreaterThan(0)
    expect(item.signs.filter((sign) => sign !== flat(sign)), 'образцы пишут малыми буквами').toEqual([])
    const screen = flat(item.screen.join('\n'))
    expect(item.signs.some((sign) => screen.includes(sign)), 'на экране есть хоть один образец').toBe(true)
  })
})

describe('правда', () => {
  it('минуты простоя посчитаны верно', () => {
    const seconds = (text: string) => [...text.matchAll(/(\d+) (сут|ч|мин|с)(?=\s|$)/g)].reduce((sum, [, count, unit]) => sum + Number(count) * { сут: 86_400, ч: 3600, мин: 60, с: 1 }[unit as 'ч']!, 0)
    for (const [goal, month, year] of TABLES.find((table) => table.id === 'slo')!.rows) {
      const allowed = 1 - Number(goal!.replace(' %', '').replace(',', '.')) / 100
      expect(Math.abs(seconds(month!) - allowed * 30 * 86_400), `${goal} за месяц`).toBeLessThan(1)
      expect(Math.abs(seconds(year!) - allowed * 365 * 86_400), `${goal} за год`).toBeLessThan(1)
    }
  })

  it('в таблицах нет дыр и повторов', () => {
    for (const table of TABLES) {
      expect(table.rows.filter((row) => row.length !== table.head.length || row.some((cell) => !cell.trim())), table.id).toEqual([])
      unique(table.rows.map((row) => row[0]!))
    }
  })

  it('адреса только учебные', () => {
    const found = texts.flatMap(([, text]) => text.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) ?? [])
    expect(found.length).toBeGreaterThan(20)
    expect(found.filter((ip) => !/^(10\.0\.0\.|203\.0\.113\.|198\.51\.100\.|10\.244\.|127\.0\.0\.1$|0\.0\.0\.0$)/.test(ip))).toEqual([])
  })
})

describe('набрано по правилам', () => {
  it('тире, ёлочки, без восклицаний, двойных пробелов и непарных кавычек', () => {
    expect(bad(/ - /), 'дефис вместо тире').toEqual([])
    expect(bad(/"/), 'прямые кавычки').toEqual([])
    expect(bad(/!/), 'восклицательный знак').toEqual([])
    expect(bad(/ {2,}|\s$|^\s/), 'лишний пробел').toEqual([])
    expect(bad(/\p{Extended_Pictographic}/u), 'эмодзи').toEqual([])
    expect(prose.filter(([, text]) => (text.split('`').length - 1) % 2 === 1), 'непарная обратная кавычка').toEqual([])
    expect(bad(/\d-\d/), 'дефис в диапазоне').toEqual([])
  })

  it('к ученику обращаются так, чтобы пол не угадывался', () => {
    expect(bad(/(?:^|[\s(«])ты (?:\S+ )?\S+(?:лся|л)(?=[\s,.:;?)»]|$)/i)).toEqual([])
  })
})
