import { describe, expect, it } from 'vitest'
import { PLAN } from '@/shared/net/plan'
import { changed, STAGES } from './logic'

describe('письмо в конвертах', () => {
  it('на ноутбуке каждый шаг добавляет один конверт снаружи', () => {
    expect(STAGES.slice(0, 4).map((stage) => stage.layers.map((layer) => layer.id))).toEqual([['data'], ['port', 'data'], ['ip', 'port', 'data'], ['mac', 'ip', 'port', 'data']])
  })
  it('на роутере меняются внешний конверт и адрес отправителя, а порт и записка те же', () => {
    expect(changed(STAGES[3]!, STAGES[4]!)).toEqual(['mac', 'ip'])
  })
  it('адрес сайта не меняется всю дорогу', () => {
    const goals = STAGES.flatMap((stage) => stage.layers.filter((layer) => layer.id === 'ip').map((layer) => layer.to))
    expect(new Set(goals)).toEqual(new Set([PLAN.siteAddress]))
  })
  it('сайт получает ту же записку', () => {
    expect(STAGES.at(-1)!.layers).toEqual(STAGES[0]!.layers)
  })
})
