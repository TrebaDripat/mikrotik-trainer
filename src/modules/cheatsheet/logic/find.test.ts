import { describe, expect, it } from 'vitest'
import type { Filter } from '../store'
import { findRows } from './find'

const ids = (query: string, filter: Filter = 'all') => {
  const { groups, winbox } = findRows(query, filter)
  return [...groups.flatMap(({ rows }) => rows.map((row) => row.id)), ...winbox.map((row) => row.id)]
}

describe('поиск', () => {
  it.each([
    ['пароль wi-fi', 'wifi-password'],
    ['Пароля вай-фай', 'wifi-password'],
    ['вайфай пароль', 'wifi-password'],
    ['Security Profiles', 'wifi-password'],
    ['passphrase', 'wifi-password'],
    ['IP > Routes', 'routes'],
    ['маршрутом', 'routes'],
    ['закрепить адреса', 'make-static'],
    ['постоянный адрес', 'make-static'],
    ['make static', 'window-actions'],
    ['dstnat', 'port-forward'],
    ['проброс портов', 'port-forward'],
    ['sntp', 'ntp-client'],
    ['время', 'ntp-client'],
    ['темная тема', 'theme'],
    ['безопасный режим', 'safe-mode'],
  ])('«%s» находит нужную строку', (query, id) => {
    expect(ids(query)).toContain(id)
  })

  it('ищет все слова сразу, а не любое из них', () => {
    expect(ids('пароль wi-fi')).toEqual(['wifi-password'])
  })

  it('пустой запрос показывает всё, бессмысленный — ничего', () => {
    expect(ids('')).toEqual(ids('  > '))
    expect(ids('').length).toBeGreaterThan(40)
    expect(findRows('кофеварка', 'all').total).toBe(0)
  })

  it('группа сужает поиск', () => {
    expect(ids('', 'routes')).toContain('vrf')
    expect(ids('пароль', 'routes')).toEqual([])
    expect(ids('', 'winbox')).toContain('add')
    expect(ids('', 'winbox')).not.toContain('routes')
  })
})
