import { describe, expect, it } from 'vitest'
import { PLAN } from '@/shared/net/plan'
import { portRows, sendAll, sendPacket, STAND_HOSTS, START_STAND, vlanRows, type HostKey, type Stand } from './vlan'
import { packetPath, portX, rowY, trunkPortX } from '../vlan/scene-layout'
import { allText, stepText } from '../texts/vlan'

const paint = (patch: Partial<Stand['access']>, trunk: Partial<Stand['trunk']> = {}): Stand => ({
  access: { ...START_STAND.access, ...patch },
  trunk: { ...START_STAND.trunk, ...trunk },
})
const events = (stand: Stand, from: HostKey, to: HostKey) => sendPacket(stand, from, to).steps.map((step) => step.event)

describe('стенд VLAN', () => {
  it('внутри своего VLAN пакет доходит, наклейка есть только между портами', () => {
    const flight = sendPacket(START_STAND, 'accountant', 'server')
    expect(flight.outcome).toBe('delivered')
    expect(flight.steps.map((step) => [step.event, step.tag])).toEqual([
      ['leave', null],
      ['tag', 10],
      ['trunk', 10],
      ['untag', null],
      ['arrive', null],
    ])
    expect(sendPacket(START_STAND, 'guestAp', 'guestLaptop').steps[1]!.tag).toBe(PLAN.guestVlan)
  })

  it('соседи по свитчу обходятся без кабеля', () => {
    expect(events(paint({}, { 10: false }), 'accountant', 'director')).toEqual(['leave', 'tag', 'untag', 'arrive'])
  })

  it('чужой цвет не выпускают ни на том же свитче, ни за кабелем', () => {
    expect(events(START_STAND, 'guestLaptop', 'director')).toEqual(['leave', 'tag', 'wrong-colour'])
    expect(events(START_STAND, 'guestLaptop', 'server')).toEqual(['leave', 'tag', 'trunk', 'wrong-colour'])
    expect(sendPacket(START_STAND, 'guestLaptop', 'server').outcome).toBe('isolated')
  })

  it('без галочки на кабеле пакет застревает перед ним, другой цвет это не задевает', () => {
    const stand = paint({}, { 20: false })
    expect(events(stand, 'guestLaptop', 'guestAp')).toEqual(['leave', 'tag', 'not-allowed'])
    expect(sendPacket(stand, 'accountant', 'server').outcome).toBe('delivered')
  })

  it('доставка зависит только от цветов: любая пара одного цвета связана в обе стороны', () => {
    for (const a of STAND_HOSTS) {
      for (const b of STAND_HOSTS) {
        if (a.id === b.id) continue
        const same = START_STAND.access[a.id] === START_STAND.access[b.id]
        expect(sendPacket(START_STAND, a.id, b.id).outcome).toBe(same ? 'delivered' : 'isolated')
      }
    }
  })

  it('таблицы WinBox повторяют схему', () => {
    expect(portRows(START_STAND, 'left')).toEqual([
      { iface: 'ether2', pvid: 10 },
      { iface: 'ether3', pvid: 10 },
      { iface: 'ether4', pvid: 20 },
      { iface: 'ether5', pvid: 1 },
    ])
    expect(vlanRows(START_STAND, 'left')).toEqual([
      { vlan: 10, tagged: ['ether5'], untagged: ['ether2', 'ether3'] },
      { vlan: 20, tagged: ['ether5'], untagged: ['ether4'] },
    ])
    const changed = paint({ director: 20 }, { 10: false })
    expect(portRows(changed, 'left')[1]).toEqual({ iface: 'ether3', pvid: 20 })
    expect(vlanRows(changed, 'left')).toEqual([
      { vlan: 10, tagged: [], untagged: ['ether2'] },
      { vlan: 20, tagged: ['ether5'], untagged: ['ether3', 'ether4'] },
    ])
  })

  it('«Пустить всех сразу»: на кабеле в один момент два цвета', () => {
    const flights = sendAll(START_STAND)
    expect(new Set(flights.map((flight) => flight.steps[2]!.tag))).toEqual(new Set([10, 20]))
    expect(allText(flights, 2).text).toContain('два цвета')
    expect(allText(flights, 4).text).toBe('Дошли 3 из 3.')
    expect(allText(sendAll(paint({ guestAp: 10 })), 4).text).toContain('Дошли 2 из 3.')
    expect(allText(sendAll(paint({}, { 10: false, 20: false })), 2).text).toContain('никто')
  })

  it('картинка ставит пакет туда, где его остановила логика', () => {
    const width = 1200
    const stop = (stand: Stand, from: HostKey, to: HostKey) => {
      const flight = sendPacket(stand, from, to)
      return packetPath(flight, flight.steps.length - 1, 0, width).at(-1)!
    }
    // Запрет на кабеле: пакет стоит у ether5 своего свитча, на какой бы стороне ни был отправитель.
    expect(stop(paint({}, { 20: false }), 'guestLaptop', 'guestAp').x).toBe(trunkPortX('left', width))
    expect(stop(paint({}, { 20: false }), 'guestAp', 'guestLaptop').x).toBe(trunkPortX('right', width))
    // Чужой цвет: пакет уже на свитче получателя, напротив его порта, но не в самом порту.
    const wrong = stop(START_STAND, 'accountant', 'guestAp')
    expect(wrong.y).toBe(rowY('guestAp'))
    expect(wrong.x).toBeLessThan(portX('right', width))
    expect(wrong.x).toBeGreaterThan(width / 2)
  })

  it('причину обрыва называет правильными цветом и портом', () => {
    expect(stepText(sendPacket(START_STAND, 'accountant', 'guestAp'), 3).text).toContain('Наклейка синяя, а порт ether3 — оранжевый')
    expect(stepText(sendPacket(paint({}, { 20: false }), 'guestLaptop', 'guestAp'), 2).text).toContain('VLAN 20')
  })
})
