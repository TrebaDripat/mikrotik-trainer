import { describe, expect, it } from 'vitest'
import { CHANGES, changeById, type ChangeId } from './changes'
import { advice, enabled, fastest, goalReached, move, score, spotOf, STAGES, START_LINE, toggle, travel, type Line, type StageId } from './logic'
import { logOf } from './logs'
import { bar } from './print'

const ALL = CHANGES.map((change) => change.id)
const CHECKS: StageId[] = ['lint', 'leaks', 'test', 'scan', 'staging']
const FULL: Line = CHECKS.reduce(toggle, START_LINE)
const without = (id: StageId) => toggle(FULL, id)
const endOf = (line: Line, id: ChangeId) => travel(line, id).end

describe('лента', () => {
  it('пустая лента пропускает всё, полная останавливает всё, что можно поймать', () => {
    expect(ALL.every((id) => endOf(START_LINE, id) === 'shop')).toBe(true)
    expect(ALL.filter((id) => endOf(FULL, id) === 'shop')).toEqual(['mug', 'slow'])
    expect(goalReached(FULL, ALL)).toBe(true)
    expect(goalReached(FULL, ALL.slice(1))).toBe(false)
  })

  it('каждую ошибку видит ровно один этап: выключи его, и она у покупателей', () => {
    for (const { id, caughtBy } of CHANGES) {
      if (!caughtBy) continue
      expect([id, endOf(without(caughtBy), id)]).toEqual([id, 'shop'])
      expect(goalReached(without(caughtBy), ALL)).toBe(false)
      expect(advice(without(caughtBy), ALL)).toContain(STAGES[caughtBy].name)
    }
  })

  it('до сборки проверять и выкатывать нечего, даже хорошую правку', () => {
    const early = move(move(FULL, 'scan', -1), 'scan', -1)
    expect(endOf(early, 'mug')).toBe('no-image')
    expect(goalReached(early, ALL)).toBe(false)
    expect(travel(toggle(FULL, 'build'), 'mug')).toMatchObject({ end: 'no-image', path: ['test', 'lint', 'scan'] })
    expect(advice(toggle(FULL, 'build'), [])).toContain('Сборка выключена')
  })

  it('прод всегда последний и не выключается', () => {
    expect(toggle(FULL, 'prod')).toBe(FULL)
    expect(move(FULL, 'approve', 1).order.at(-1)).toBe('prod')
  })

  it('короткие проверки впереди экономят Илье время, «да» человека его тратит и ничего не ловит', () => {
    expect(score(fastest(FULL), ALL).answer!).toBeLessThan(score(FULL, ALL).answer!)
    const asked = toggle(FULL, 'approve')
    expect(ALL.map((id) => endOf(asked, id))).toEqual(ALL.map((id) => endOf(FULL, id)))
    expect(score(asked, ALL).road! - score(FULL, ALL).road!).toBe(STAGES.approve.seconds)
  })

  it('едут друг за другом и расходятся по своим местам', () => {
    const at = (tick: number) => ALL.map((id) => spotOf(FULL, [], { ids: ALL, tick }, id).at)
    expect(at(0)).toEqual(['belt', 'stack', 'stack', 'stack', 'stack', 'stack', 'stack'])
    expect(at(99)).toEqual(['shop', 'bin', 'bin', 'bin', 'bin', 'bin', 'shop'])
  })
})

describe('журналы', () => {
  const line = FULL
  it('этап, который поймал, печатает ошибку и код 1, остальные проходят', () => {
    for (const { id, caughtBy } of CHANGES)
      for (const stage of travel(line, id).path) {
        const log = logOf(travel(line, id), stage, 'github')!
        expect([id, stage, log.ok]).toEqual([id, stage, stage !== caughtBy])
        expect(log.lines.some((row) => row.includes('exit code 1'))).toBe(!log.ok)
        expect(log.look).not.toBe('')
      }
  })

  it('строка журнала указывает туда же, куда правка Ильи', () => {
    const typo = changeById('typo')
    const code = typo.diff[1]!.slice(2)
    expect(typo.log.find((row) => row.startsWith('41 |'))).toBe(`41 | ${code}`)
    // Знак 12 и крышки стоят ровно под опечаткой.
    expect(code.indexOf('ordr_id') + 1).toBe(12)
    expect(typo.log.find((row) => row.includes('^'))!.indexOf('^')).toBe(typo.log.find((row) => row.startsWith('41 |'))!.indexOf('ordr_id'))
  })

  it('сам пароль в журнал не попадает, а беспорядок в нём посчитан верно', () => {
    const { diff, log } = changeById('password')
    const secret = /"(.+)"/.exec(diff[0]!)![1]!
    expect(log.join('\n')).not.toContain(secret)
    const counts = [...secret].reduce<Record<string, number>>((all, sign) => ({ ...all, [sign]: (all[sign] ?? 0) + 1 }), {})
    const entropy = Object.values(counts).reduce((sum, count) => sum - (count / secret.length) * Math.log2(count / secret.length), 0)
    expect(log).toContain(`Entropy:     ${entropy.toFixed(6)}`)
  })

  it('числа теста сходятся с правкой: 990 вместо 900', () => {
    expect([1000 - (1000 * 10) / 100, 1000 - 10]).toEqual([900, 990])
    expect(changeById('discount').log).toContain('E       assert 990 == 900')
    expect(bar('test session starts')).toBe('============================= test session starts ==============================')
    expect(changeById('discount').log.filter((row) => row.startsWith('=')).every((row) => row.length === 80)).toBe(true)
  })

  it('забытая настройка без staging роняет магазин с той же строкой', () => {
    const trip = travel(without('staging'), 'setting')
    expect(logOf(trip, 'prod', 'gitlab')!.lines).toContain("KeyError: 'DELIVERY_URL'")
    expect(logOf(trip, 'staging', 'gitlab')).toBeNull()
    expect(enabled(without('staging'))).not.toContain('staging')
  })
})
