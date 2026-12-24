import { describe, expect, it } from 'vitest'
import { address, publish, reply, START, stuckAt, told, VISITORS, walk, type Setup } from './logic'

const good: Setup = { left: '8080', right: '8080', listen: '0.0.0.0' }
const reached = (setup: Setup) => VISITORS.filter(({ id }) => stuckAt(setup, id) === null).map(({ id }) => id)

describe('проброс порта', () => {
  it('в начале здорова только проверка изнутри: программа слушает сама себя', () => {
    expect(reached(START)).toEqual(['health'])
    expect(stuckAt(START, 'buyer')).toBe('program')
  })

  it('без проброса снаружи не попасть, а соседу он и не нужен', () => {
    expect(reached({ ...good, left: 'none' })).toEqual(['neighbour', 'health'])
    expect(publish({ ...good, left: 'none' })).toBe('')
  })

  it('127.0.0.1 слева пускает только сам сервер', () => {
    expect(reached({ ...good, left: 'self' })).toEqual(['server', 'neighbour', 'health'])
    expect(publish({ ...good, left: 'self' })).toBe('-p 127.0.0.1:8080:8080')
  })

  it('левое число попадает в адрес, правое нет', () => {
    expect(address(good, 'buyer')).toBe('http://shop.example:8080')
    expect(address({ ...good, left: '80' }, 'buyer')).toBe('http://shop.example')
    expect(address({ ...good, right: '80' }, 'buyer')).toBe('http://shop.example:8080')
  })

  it('ошибка в правом числе останавливает у контейнера и видна в ответе curl', () => {
    const wrong: Setup = { ...good, right: '80' }
    expect(walk(wrong, 'server')).toEqual({ server: 'pass', container: 'stuck', program: 'unseen' })
    expect(reply(wrong, 'server')).toContain('Connection reset by peer')
    expect(reply({ ...good, left: 'none' }, 'server')).toContain("Couldn't connect to server")
    expect(told(wrong, 'server')).toContain('8080')
  })

  it('сосед идёт мимо двери сервера', () => {
    expect(walk({ ...good, left: 'none' }, 'neighbour')).toEqual({ server: 'aside', container: 'pass', program: 'pass' })
    // Своей сети в команде нет, а в сети по умолчанию имя api никто не знает.
    expect(address(good, 'neighbour')).toBe('curl 172.17.0.3:8080/health')
  })
})
