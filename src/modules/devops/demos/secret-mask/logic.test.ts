import { describe, expect, it } from 'vitest'
import { journal, mask, peek, STARS, WAYS } from './logic'

const way = (id: string) => WAYS.find((item) => item.id === id)!

describe('маска в журнале конвейера', () => {
  it('прячет точную строку, где бы она ни стояла', () => {
    expect(mask('пароль kot, ещё раз kot', 'kot')).toBe(`пароль ${STARS}, ещё раз ${STARS}`)
    expect(journal(way('inside'))).toEqual([`https://robot:${STARS}@registry.shop.example`])
    expect(peek(way('inside'))).toBeNull()
  })

  it('секрет, напечатанный как есть, не виден ни в одном случае', () => {
    for (const { secret } of WAYS) expect(mask(secret, secret)).toBe(STARS)
  })

  it('перевёрнутый, разрезанный и завёрнутый секрет чужой собирает из одного журнала', () => {
    for (const id of ['backwards', 'parts', 'base64']) {
      expect(journal(way(id)).join('\n'), id).not.toContain(STARS)
      expect(peek(way(id))?.gets, id).toBe(way(id).secret)
    }
  })

  it('поле из JSON утекает без всяких хитростей: маска знает только весь JSON', () => {
    const { command, gets } = peek(way('json'))!
    expect(command).toBeNull()
    expect(JSON.parse(way('json').secret)).toMatchObject({ password: gets })
  })
})
