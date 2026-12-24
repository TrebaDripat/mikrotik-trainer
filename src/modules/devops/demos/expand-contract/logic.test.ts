import { describe, expect, it } from 'vitest'
import { advice, allowed, health, liveProgram, play, PROGRAMS, START, told, wayBack, type Move, type World } from './logic'

const go = (world: World, ...moves: Move[]) => moves.reduce(play, world)
const now = (world: World) => health(liveProgram(world), world).state
const back = (world: World) => wayBack(world)?.health.state

describe('старая и новая программа над одной базой', () => {
  it('переименовали разом: новая работает, старая падает, откат роняет магазин', () => {
    expect(now(START.rename)).toBe('fine')
    expect(back(START.rename)).toBe('broken')
    const rolled = play(START.rename, 'rollback')
    expect(health(liveProgram(rolled), rolled)).toEqual({ state: 'broken', error: 'column "comment" does not exist' })
    expect(rolled.orders).toEqual(START.rename.orders)
  })

  it('по советам картинки магазин не падает ни разу, и до последнего шага можно вернуться на одну версию', () => {
    let world = START.steps
    const path: Move[] = []
    for (let move = advice(world); move; move = advice(world)) {
      world = play(world, move)
      path.push(move)
      expect(now(world), path.join(' ')).toBe('fine')
      if (move !== 'drop' && world.live > 0) expect(back(world), path.join(' ')).toBe('fine')
    }
    expect(path).toEqual(['add', 'deploy', 'fill', 'deploy', 'deploy', 'drop'])
    expect(back(world)).toBe('broken')
  })

  it('программа раньше базы: заказ не сохраняется, новая колонка её оживляет', () => {
    const early = play(START.steps, 'deploy')
    expect(health(liveProgram(early), early)).toEqual({ state: 'broken', error: 'column "note" of relation "orders" does not exist' })
    expect(early.orders).toHaveLength(START.steps.orders.length)
    expect(advice(early)).toBe('add')
    expect(now(play(early, 'add'))).toBe('fine')
  })

  it('перенесли слишком рано или не перенесли совсем: примечаний не видно, а ошибки нет', () => {
    expect(now(go(START.steps, 'add', 'deploy', 'deploy'))).toBe('blind')
    const early = go(START.steps, 'add', 'fill')
    expect(early.orders.at(-1)).toMatchObject({ note: null })
    expect(told(early, 'fill')).toContain('Рано')
  })

  it('после 1.7.0 на две версии назад без потерь уже не вернуться', () => {
    const world = go(START.steps, 'add', 'deploy', 'fill', 'deploy', 'deploy')
    expect(PROGRAMS.steps.map((program) => health(program, world).state)).toEqual(['blind', 'blind', 'fine', 'fine'])
  })

  it('удалили раньше времени: откат не спасает, и о каждом ходе есть что сказать', () => {
    const world = go(START.steps, 'add', 'deploy', 'fill', 'drop')
    expect([now(world), back(world)]).toEqual(['broken', 'broken'])
    for (const move of allowed(world)) expect(told(play(world, move), move)).not.toContain('undefined')
  })

  it('слова не хвалят сломанный магазин, какой бы дорогой к нему ни пришли', () => {
    const seen = new Set<string>()
    const visit = (world: World, depth: number) => {
      for (const move of depth > 0 ? allowed(world) : []) {
        const next = play(world, move)
        const key = `${move} ${next.live} ${next.columns.join()} ${now(next)} ${depth}`
        if (seen.has(key)) continue
        seen.add(key)
        if (now(next) === 'broken') expect(told(next, move), key).not.toMatch(/ожил|как раньше|ничего не заметили/)
        visit(next, depth - 1)
      }
    }
    visit(START.steps, 6)
    visit(START.rename, 3)
    expect(seen.size).toBeGreaterThan(40)
  })
})
