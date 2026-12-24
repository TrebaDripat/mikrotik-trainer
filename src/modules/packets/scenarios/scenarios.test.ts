import { describe, expect, it } from 'vitest'
import { parseIp } from '@/shared/net/ip'
import { MAC, PLAN } from '@/shared/net/plan'
import { caption, changedFields, continued, inspect, macNode, macOwner } from '../label'
import { SCENARIOS, scenarioById, stepsOf } from '.'
import { FOREIGN_MAC, UNKNOWN_MAC, type ScenarioId, type Step } from './types'

/** Все сценарии вместе с обеими ветками развилки DHCP. */
const LINES = SCENARIOS.flatMap((scenario) =>
  scenario.fork ? scenario.fork.options.map((option) => ({ name: `${scenario.id} (${option.value})`, steps: option.steps })) : [{ name: scenario.id, steps: scenario.steps }],
)
const EACH = LINES.flatMap(({ name, steps }) => steps.map((step, index) => ({ at: `${name}: ${step.id}`, steps, index, step })))
const step = (id: ScenarioId, stepId: string): Step => scenarioById(id).steps.find((item) => item.id === stepId)!
const ends = ({ parcel: { from, to } }: Step) => ({ from: `${from.ip}:${from.port}`, to: `${to.ip}:${to.port}` })

describe('наклейки сходятся с учебной сетью', () => {
  const ips = new Set<string>([...Object.values(PLAN).filter((value) => parseIp(String(value)) !== null).map(String), '0.0.0.0', '255.255.255.255'])
  const macs = new Set<string>([...Object.values(MAC), UNKNOWN_MAC, FOREIGN_MAC])

  it.each(EACH)('$at: адреса только из PLAN и MAC', ({ step: { parcel, page } }) => {
    for (const side of [parcel.from, parcel.to]) {
      expect(ips).toContain(side.ip)
      expect(macs).toContain(side.mac)
    }
    for (const { value } of page.rows) {
      if (/^\d+\.\d+/.test(value)) expect(ips).toContain(value.split(':')[0])
      if (/^\w\w:\w\w:/.test(value)) expect(macs).toContain(value)
    }
  })

  it.each(EACH)('$at: MAC на наклейке принадлежат последнему участку пути', ({ step: { path, parcel, shout } }) => {
    if (path.length < 2 || parcel.to.mac === FOREIGN_MAC) return
    expect(macNode(parcel.from.mac)).toBe(path.at(-2))
    if (!shout) expect(macNode(parcel.to.mac)).toBe(path.at(-1))
  })

  it.each(EACH)('$at: кричат всем только на FF:FF:FF:FF:FF:FF и только внутри локальной сети', ({ step: { path, parcel, shout } }) => {
    expect(parcel.to.mac === MAC.broadcast).toBe(Boolean(shout))
    if (parcel.to.ip === '255.255.255.255') expect(parcel.to.mac).toBe(MAC.broadcast)
    if (shout) expect(path.every((node) => ['laptop', 'camera', 'router'].includes(node))).toBe(true)
  })

  it.each(EACH)('$at: у каждого поля есть пояснение, у шага есть тексты', ({ steps, index, step: item }) => {
    for (const field of inspect(steps, index)) expect(field.about, field.id).not.toBe('')
    expect(caption(item.parcel.from, 'from')).not.toBe('')
    expect(caption(item.parcel.to, 'to')).not.toBe('')
    const texts = [item.title, item.parcel.inside, item.winbox.path, item.winbox.note, ...item.plain, ...Object.values(item.notes ?? {})]
    for (const text of texts) {
      expect(text.length).toBeGreaterThan(3)
      expect(text, 'без восклицаний и консольных команд').not.toMatch(/!|\/ip |print|undefined/)
    }
  })
})

describe('посылка едет дальше без скачков', () => {
  it.each(EACH.filter(({ step: item }) => item.continues))('$at: стартует там, где остановилась', ({ steps, index, step: item }) => {
    const before = continued(steps, index)
    expect(before, 'шаг, на который ссылается continues').toBeDefined()
    expect(steps.indexOf(before!)).toBeLessThan(index)
    expect(item.path[0]).toBe(before!.path.at(-1))
    expect(item.parcel.inside).toBe(before!.parcel.inside)
  })

  it.each(EACH)('$at: IP меняют только на столе роутера, а MAC только когда посылка едет дальше', ({ steps, index, step: item }) => {
    const changed = changedFields(steps, index)
    const onDesk = item.path.length === 1 && item.path[0] === 'router'
    if (changed.some((id) => /Ip|Port/.test(id))) expect(onDesk).toBe(true)
    if (changed.some((id) => id.endsWith('Mac'))) expect(item.path.length).toBeGreaterThan(1)
  })
})

describe('DHCP', () => {
  const both = scenarioById('dhcp').fork!.options

  it.each(both)('ответ $value: четыре посылки DORA, у ноутбука нет адреса до Acknowledge', ({ steps }) => {
    expect(steps.map((item) => item.parcel.name)).toEqual(['Discover', 'Offer', 'Request', 'Acknowledge'])
    expect(steps.map((item) => item.laptop?.ip)).toEqual(['0.0.0.0', '0.0.0.0', '0.0.0.0', PLAN.laptopAddress])
    for (const item of [steps[0]!, steps[2]!]) expect(ends(item)).toEqual({ from: '0.0.0.0:68', to: '255.255.255.255:67' })
    for (const item of [steps[1]!, steps[3]!]) expect(ends(item).from).toBe(`${PLAN.lanGateway}:67`)
  })

  it('по умолчанию отвечает всем, лично отвечает на MAC и адрес ноутбука', () => {
    const offer = (reply: 'all' | 'personal') => stepsOf(scenarioById('dhcp'), reply)[1]!
    expect(scenarioById('dhcp').steps[1]).toEqual(offer('all'))
    expect(offer('all').parcel.to).toEqual({ ip: '255.255.255.255', port: 68, mac: MAC.broadcast })
    expect(offer('personal').parcel.to).toEqual({ ip: PLAN.laptopAddress, port: 68, mac: MAC.laptop })
  })
})

describe('ARP и DNS', () => {
  it('в чужую сеть посылка едет с IP сайта и MAC шлюза, соседу с его собственным MAC', () => {
    expect(step('arp', 'send').parcel.to).toEqual({ ip: PLAN.siteAddress, mac: MAC.routerLan })
    expect(step('arp', 'neighbour').parcel.to).toEqual({ ip: PLAN.cameraAddress, mac: MAC.camera })
    expect(changedFields(scenarioById('arp').steps, 3)).toEqual(['toMac'])
    expect(macOwner(step('arp', 'send').parcel.to), 'на наклейке видно, что MAC не сайта').toBe('роутер')
    expect(macOwner(step('arp', 'neighbour').parcel.to)).toBeUndefined()
  })

  it('роутер спрашивает провайдера своим новым вопросом, а второй раз отвечает из кэша', () => {
    const { steps } = scenarioById('dns')
    const upstream = step('dns', 'upstream')
    expect(upstream.continues).toBeUndefined()
    expect(upstream.parcel.from.ip).toBe(PLAN.wanAddress)
    expect(upstream.parcel.from.port).not.toBe(step('dns', 'ask').parcel.from.port)
    const again = steps.findIndex((item) => item.id === 'again')
    expect(steps.slice(again).flatMap((item) => item.path)).not.toContain('provider')
  })
})

describe('NAT', () => {
  const mirror = (a: Step, b: Step) => {
    expect(ends(a).from).toBe(ends(b).to)
    expect(ends(a).to).toBe(ends(b).from)
  }

  it('masquerade меняет только «От кого», обратный путь зеркален прямому', () => {
    const { steps } = scenarioById('masquerade')
    expect(ends(step('masquerade', 'out')).from).toBe(`${PLAN.laptopAddress}:51514`)
    expect(ends(step('masquerade', 'masquerade')).from).toBe(`${PLAN.wanAddress}:51514`)
    expect(changedFields(steps, 1)).toEqual(['fromIp'])
    mirror(step('masquerade', 'out'), step('masquerade', 'home'))
    mirror(step('masquerade', 'at-site'), step('masquerade', 'answer'))
  })

  it('dst-nat меняет только «Кому», обратный путь зеркален прямому', () => {
    const { steps } = scenarioById('port-forward')
    expect(ends(step('port-forward', 'knock')).to).toBe(`${PLAN.wanAddress}:8080`)
    expect(ends(step('port-forward', 'dst-nat')).to).toBe(`${PLAN.cameraAddress}:80`)
    expect(changedFields(steps, 1)).toEqual(['toIp', 'toPort'])
    mirror(step('port-forward', 'knock'), step('port-forward', 'seen'))
    mirror(step('port-forward', 'to-camera'), step('port-forward', 'reply'))
  })

  it('фильтр видит внутренний адрес и порт, а не 8080', () => {
    const filter = step('port-forward', 'filter')
    expect(ends(filter).to).toBe(`${PLAN.cameraAddress}:80`)
    expect(filter.page.rows.map((row) => row.value)).toEqual([PLAN.cameraAddress, '6 (tcp)', '80', PLAN.wanName, 'accept'])
    expect(changedFields(scenarioById('port-forward').steps, 2)).toEqual([])
  })

  it('тетрадь пуста до переклейки и дальше хранит обе стороны соединения', () => {
    for (const id of ['masquerade', 'port-forward'] as const) {
      const [first, relabel, ...rest] = scenarioById(id).steps
      expect(first!.page.rows).toEqual([])
      expect(relabel!.page.mark).toBe('written')
      for (const item of rest.filter((later) => later.page.tab === 'Connections')) expect(item.page.rows).toEqual(relabel!.page.rows)
      const values = relabel!.page.rows.map((row) => row.value)
      expect(values).toContain(ends(first!).from)
      expect(values).toContain(id === 'masquerade' ? ends(relabel!).from : ends(relabel!).to)
    }
  })
})
