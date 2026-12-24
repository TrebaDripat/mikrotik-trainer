import { describe, expect, it } from 'vitest'
import { shopServer } from '@/core/shell'
import { BUGS, flip, onStaging, placeOf, reached, told, TRAITS, type Bug } from './logic'

const bug = (id: Bug['id']) => BUGS.find((item) => item.id === id)!
const ALL = TRAITS.map(({ id }) => id)

describe('стейдж и прод', () => {
  it('непохожий стейдж пропускает всё, кроме опечатки', () => {
    expect(BUGS.map((item) => placeOf(item, []))).toEqual(['dev', 'prod', 'prod', 'prod', 'prod'])
    expect(reached([])).toBe(4)
  })

  it('каждое совпадение ловит свою ошибку и ничью больше', () => {
    for (const trait of TRAITS) {
      const caught = BUGS.filter((item) => placeOf(item, [trait.id]) === 'staging')
      expect(caught.map((item) => item.needs)).toEqual([trait.id])
    }
  })

  it('даже точная копия не покажет толпу покупателей', () => {
    expect(reached(ALL)).toBe(1)
    expect(placeOf(bug('crowd'), ALL)).toBe('prod')
  })

  it('стейдж отличается от прода, пока его не подогнали, и обратно тоже', () => {
    for (const trait of TRAITS) {
      expect(onStaging(trait, [])).not.toBe(trait.prod)
      expect(onStaging(trait, flip([], trait.id))).toBe(trait.prod)
      expect(flip(flip([], trait.id), trait.id)).toEqual([])
    }
  })

  it('рассказ совпадает с тем, где ошибку нашли, а версия базы - с учебным сервером', () => {
    expect(told(bug('variable'), [])).toContain("KeyError: 'MAIL_FROM'")
    expect(told(bug('variable'), ['env'])).toContain('на репетиции')
    for (const item of BUGS) for (const same of [[], ALL]) expect(told(item, same)).not.toBe('')
    const { prod } = TRAITS.find(({ id }) => id === 'version')!
    expect(Object.keys(shopServer().packages)).toContain(`postgresql-${prod}`)
  })
})
