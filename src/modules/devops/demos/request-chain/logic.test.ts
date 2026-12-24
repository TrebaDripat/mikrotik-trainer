import { describe, expect, it } from 'vitest'
import { answerApi, SHOP } from '@/core/shell/shop'
import { PARTS, sights, toggle, told, wires, type Off, type Part } from './logic'

const moods = (...off: Part[]) => Object.fromEntries(sights(off).map(({ id, mood }) => [id, mood]))

describe('магазин по частям', () => {
  it('части те же, что во всём направлении', () => {
    expect(PARTS.map(({ id }) => id).sort()).toEqual(Object.keys(SHOP.parts).sort())
  })

  it('умирает одна часть - пропадает только своё', () => {
    expect(moods()).toEqual({ home: 'ok', catalog: 'ok', order: 'ok', mail: 'ok' })
    expect(moods('worker')).toEqual({ home: 'ok', catalog: 'ok', order: 'ok', mail: 'weak' })
    expect(moods('cache')).toEqual({ home: 'ok', catalog: 'weak', order: 'ok', mail: 'ok' })
    expect(moods('api')).toEqual({ home: 'ok', catalog: 'bad', order: 'bad', mail: 'ok' })
    expect(moods('web')).toEqual({ home: 'bad', catalog: 'bad', order: 'bad', mail: 'ok' })
    expect(moods('db')).toEqual({ home: 'ok', catalog: 'weak', order: 'bad', mail: 'bad' })
  })

  it('без базы и без кэша каталог отвечает той же ошибкой, что и учебный сервер', () => {
    expect(moods('db', 'cache').catalog).toBe('bad')
    const { status } = answerApi({ version: '1.4.2', dbError: 'база молчит', diskFull: false, orders: 0 }, 'GET', '/api/products')
    expect(sights(['db', 'cache'])[1]!.text).toContain(String(status))
  })

  it('запрос останавливается у первой мёртвой части, дальше провода молчат', () => {
    expect(wires(['web'])).toMatchObject({ 'buyer-web': 'cut', 'web-api': 'idle', 'api-db': 'idle', 'db-worker': 'live' })
    expect(wires(['api'])).toMatchObject({ 'buyer-web': 'live', 'web-api': 'cut', 'api-cache': 'idle' })
  })

  it('часть включается обратно, и о каждом случае есть что сказать', () => {
    expect(toggle(toggle([], 'db'), 'db')).toEqual([])
    const all: Off[] = PARTS.flatMap(({ id }) => PARTS.map(({ id: other }) => (id === other ? [id] : [id, other])))
    for (const off of [[], ...all]) expect(told(off).length).toBeGreaterThan(40)
    expect(told(['db', 'api'])).toContain('`api`')
  })
})
