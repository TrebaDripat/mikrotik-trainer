import { describe, expect, it } from 'vitest'
import { commit, COLUMNS, distance, fetch, known, pull, push, START, type World } from './logic'

const names = (world: World, who: 'you' | 'ilya') => [...known(world, who)].map((id) => world.commits[id]!.name).sort()
const tip = (world: World) => world.commits[world.copies.you.main]!

describe('ты, Илья и сервер', () => {
  it('push отклонён, пока чужой коммит не соединён со своим', () => {
    expect(push(START, 'you').last?.out[0]).toBe(' ! [rejected]        main -> main (fetch first)')
    expect(push(fetch(START, 'you'), 'you').last?.out[0]).toBe(' ! [rejected]        main -> main (non-fast-forward)')
    expect(push(START, 'you').server).toBe(START.server)
  })

  it('fetch приносит чужое, но свою ветку не трогает', () => {
    const world = fetch(START, 'you')
    expect(world.copies.you.main).toBe(START.copies.you.main)
    expect(names(START, 'you')).not.toContain('И1')
    expect(names(world, 'you')).toContain('И1')
    expect(distance(START, 'you')).toEqual({ ahead: 1, behind: 0 })
    expect(distance(world, 'you')).toEqual({ ahead: 1, behind: 1 })
  })

  it('pull слиянием делает коммит с двумя родителями, и push проходит', () => {
    const world = push(pull(START, 'you', 'merge'), 'you')
    expect(tip(world)).toMatchObject({ name: 'М1', parents: [START.copies.you.main, START.server] })
    expect(world.server).toBe(world.copies.you.main)
  })

  it('pull через rebase кладёт новый коммит поверх чужого, старый уходит', () => {
    const world = pull(START, 'you', 'rebase')
    expect(tip(world)).toMatchObject({ name: 'Т1′', parents: [START.server] })
    expect(names(world, 'you')).toEqual(['А', 'Б', 'И1', 'Т1′'])
    expect(push(world, 'you').last?.out[0]).toContain('To ')
  })

  it('молчит только там, где молчит и настоящий Git', () => {
    const wrote = commit(START, 'you')
    expect(wrote.last?.out).toEqual([`[main ${wrote.copies.you.main}] …`])
    expect(fetch(fetch(START, 'you'), 'you').last?.out).toEqual([])
    let world = START
    while (Object.keys(world.commits).length < COLUMNS) world = commit(world, 'ilya')
    expect(commit(world, 'you').last?.out[0]).toContain('тренажёр:')
  })

  it('когда забирать нечего, отвечает словами Git, а не молчит', () => {
    const ahead = pull(START, 'you', 'merge')
    expect(pull(ahead, 'you', 'merge').last?.out).toEqual(['Already up to date.'])
    expect(pull(ahead, 'you', 'rebase').last?.out).toEqual(['Current branch main is up to date.'])
    expect(pull(push(ahead, 'you'), 'you', 'rebase').last?.out).toEqual(['Already up to date.'])
  })

  it('отставшая ветка без своих коммитов тоже получает отказ, но соединять ей нечего', () => {
    const world = push(push(pull(START, 'you', 'merge'), 'you'), 'ilya')
    expect(world.last?.out[0]).toContain('[rejected]')
    expect(world.told).toContain('отдавать нечего')
  })

  it('без своих коммитов pull просто двигает метку', () => {
    const world = pull(push(pull(START, 'you', 'merge'), 'you'), 'ilya', 'merge')
    expect(world.last?.out).toContain('Fast-forward')
    expect(world.copies.ilya.main).toBe(world.server)
  })

  it('сервер принимает только продолжение своей истории, как ни щёлкай', () => {
    let world = START
    for (const step of [0, 4, 1, 5, 2, 3, 7, 1, 6, 0, 1, 5, 4, 7, 5, 3, 1, 0, 0, 0, 0, 1, 3, 7]) {
      const who = step < 4 ? 'you' : 'ilya'
      const before = world.server
      world = [commit, push, fetch, (now: World, by: typeof who) => pull(now, by, step === 3 ? 'rebase' : 'merge')][step % 4]!(world, who)
      expect(known({ ...world, copies: { ...world.copies, you: { main: world.server, origin: world.server } } }, 'you').has(before)).toBe(true)
      expect(Object.keys(world.commits).length).toBeLessThanOrEqual(COLUMNS)
    }
  })
})
