import { describe, expect, it } from 'vitest'
import { PLAN } from '@/shared/net/plan'
import { hasPlate, placeDevices, sightLines, tileOf, tilesOf, TOKEN, wallsOf } from './floor'
import { addressOf, DEVICE_IDS, parseOctet, PREFIXES, problemOf, relation, roomOf, roomsOf, roomStrip, routerSeat, START_OCTETS, type Octets } from './rooms'
import { headline, problemText } from '../texts/rooms'

const move = (patch: Partial<Octets>): Octets => ({ ...START_OCTETS, ...patch })

describe('комнаты', () => {
  it.each([
    [24, 1, 254],
    [25, 2, 126],
    [26, 4, 62],
    [27, 8, 30],
    [28, 16, 14],
    [29, 32, 6],
    [30, 64, 2],
  ])('/%i: комнат %i, мест в каждой %i', (prefix, count, seats) => {
    const rooms = roomsOf(prefix)
    expect(rooms).toHaveLength(count)
    expect(rooms.every((room) => room.seats === seats)).toBe(true)
    // Комнаты идут подряд, без дыр и нахлёстов, и вместе занимают все 256 адресов.
    expect(rooms.map((room) => room.network)).toEqual(rooms.map((_, index) => index * (256 / count)))
    expect(rooms.at(-1)!.broadcast).toBe(255)
  })

  it('знает границы комнаты', () => {
    expect(roomOf(200, 26)).toMatchObject({ index: 3, network: 192, first: 193, last: 254, broadcast: 255 })
    expect(roomOf(127, 25).network).toBe(0)
    expect(roomOf(128, 25).network).toBe(128)
    expect(addressOf(START_OCTETS.laptop)).toBe(PLAN.laptopAddress)
  })

  it('стены отрезают ноутбук от роутера, а сосед по номеру остаётся рядом', () => {
    expect(relation('laptop', 'router', START_OCTETS, 24)).toBe('direct')
    expect(relation('laptop', 'router', START_OCTETS, 25)).toBe('wall')
    expect(PREFIXES.map((prefix) => relation('laptop', 'tv', START_OCTETS, prefix))).toEqual(PREFIXES.map(() => 'direct'))
    expect(relation('laptop', 'printer', move({ printer: 200 }), 26)).toBe('direct')
  })

  it('стартовые адреса годятся при любой маске', () => {
    for (const prefix of PREFIXES) for (const id of DEVICE_IDS) expect(problemOf(id, START_OCTETS, prefix)).toBeNull()
  })

  it('обычный адрес .64 становится табличкой на двери, как только появилась стена', () => {
    const octets = move({ printer: 64 })
    expect(problemOf('printer', octets, 25)).toBeNull()
    expect(problemOf('printer', octets, 26)).toEqual({ kind: 'network' })
    expect(problemText('printer', octets, 26)).toContain('от .65 до .126')
    expect(relation('laptop', 'printer', octets, 26)).toBe('broken')
  })

  it('ловит громкоговоритель, занятый адрес и число не из адреса', () => {
    expect(problemOf('printer', move({ printer: 255 }), 24)).toEqual({ kind: 'broadcast' })
    expect(problemOf('printer', move({ printer: 50 }), 24)).toEqual({ kind: 'taken', by: 'camera' })
    expect(['0', '255', '256', '-1', '1.5', '', 'abc'].map(parseOctet)).toEqual([0, 255, null, null, null, null, null])
  })

  it('советует роутеру его же адрес или первый свободный в чужой комнате', () => {
    expect(routerSeat(roomOf(1, 26), START_OCTETS)).toBe(1)
    expect(routerSeat(roomOf(254, 26), START_OCTETS)).toBe(193)
    // В /30 рядом с ноутбуком и телевизором места не осталось.
    expect(routerSeat(roomOf(254, 30), START_OCTETS)).toBeNull()
  })

  it('крупный план перечисляет комнату от таблички до громкоговорителя без пропусков', () => {
    for (const prefix of PREFIXES) {
      for (const room of roomsOf(prefix)) {
        const cells = roomStrip(room, START_OCTETS)
        const covered = cells.reduce((sum, cell) => sum + (cell.kind === 'gap' ? cell.count : 1), 0)
        expect(covered).toBe(room.size)
        expect(cells.length).toBeLessThanOrEqual(12)
      }
    }
    expect(roomStrip(roomOf(254, 30), START_OCTETS).map((cell) => cell.kind)).toEqual(['door', 'seat', 'seat', 'speaker'])
  })

  it('склоняет числа в заголовке', () => {
    expect(headline(25)).toBe('Маска /25: 2 комнаты по 126 мест')
    expect(headline(26)).toBe('Маска /26: 4 комнаты по 62 места')
    expect(headline(27)).toBe('Маска /27: 8 комнат по 30 мест')
  })
})

describe('план этажа', () => {
  it('каждый адрес на своей плитке, а плитки комнаты образуют её прямоугольник', () => {
    const tiles = Array.from({ length: 256 }, (_, octet) => tileOf(octet))
    expect(new Set(tiles.map(({ x, y }) => y * 16 + x)).size).toBe(256)
    for (const prefix of PREFIXES) {
      for (const room of roomsOf(prefix)) {
        const { x, y, w, h } = tilesOf(room)
        expect(w * h).toBe(room.size)
        for (let octet = room.network; octet <= room.broadcast; octet++) {
          const tile = tiles[octet]!
          expect(tile.x >= x && tile.x < x + w && tile.y >= y && tile.y < y + h).toBe(true)
        }
        // Табличка в левом верхнем углу, громкоговоритель в правом нижнем.
        expect(tiles[room.network]).toEqual({ x, y })
        expect(tiles[room.broadcast]).toEqual({ x: x + w - 1, y: y + h - 1 })
      }
    }
  })

  it('стен ровно столько, чтобы разделить этаж на комнаты', () => {
    for (const prefix of PREFIXES) {
      const walls = wallsOf(prefix)
      const across = walls.filter((wall) => wall.axis === 'x').length + 1
      const down = walls.filter((wall) => wall.axis === 'y').length + 1
      expect(across * down).toBe(roomsOf(prefix).length)
    }
  })

  const crowd: Octets[] = [START_OCTETS, move({ camera: 2 }), move({ printer: 252, camera: 251 }), move({ router: 1, camera: 2, printer: 3, tv: 4, laptop: 5 }), move({ printer: 50 })]
  const sizes = [
    { width: 888, height: 452 },
    { width: 640, height: 452 },
    { width: 346, height: 388 },
  ]

  it('фишки не выходят из своих комнат и не закрывают друг друга', () => {
    for (const octets of crowd) {
      for (const size of sizes) {
        for (const prefix of PREFIXES) {
          const { mode, at } = placeDevices(octets, prefix, size)
          for (const id of DEVICE_IDS) {
            const tiles = tilesOf(roomOf(octets[id], prefix))
            const { x, y } = at[id]
            expect(x).toBeGreaterThan((tiles.x * size.width) / 16)
            expect(x).toBeLessThan(((tiles.x + tiles.w) * size.width) / 16)
            expect(y).toBeGreaterThan((tiles.y * size.height) / 16)
            expect(y).toBeLessThan(((tiles.y + tiles.h) * size.height) / 16)
          }
          if (mode === 'dot') continue
          const { w, h } = TOKEN[mode]
          for (const a of DEVICE_IDS) {
            for (const b of DEVICE_IDS) {
              if (a !== b) expect(Math.abs(at[a].x - at[b].x) >= w - 1 || Math.abs(at[a].y - at[b].y) >= h - 1).toBe(true)
            }
          }
        }
      }
    }
  })

  it('на широком экране у ноутбука с телевизором видны имена до /28, а числа до самого /30', () => {
    const modes = PREFIXES.map((prefix) => placeDevices(START_OCTETS, prefix, sizes[0]!).mode)
    expect(modes).toEqual(['full', 'full', 'full', 'full', 'full', 'chip', 'chip'])
    expect(hasPlate(888 / 8)).toBe(true)
  })

  it('взгляд доходит до соседа и упирается ровно в стену своей комнаты', () => {
    const size = sizes[0]!
    const { at } = placeDevices(START_OCTETS, 25, size)
    const sights = sightLines('laptop', START_OCTETS, 25, size, at)
    expect(sights.filter((sight) => sight.reaches).map((sight) => sight.to)).toEqual(['tv'])
    for (const sight of sights.filter((item) => !item.reaches)) expect(sight.end.x).toBeCloseTo(size.width / 2)
    expect(sightLines('laptop', move({ laptop: 255 }), 25, size, at)).toEqual([])
  })
})
