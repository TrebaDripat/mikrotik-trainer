import { describe, expect, it } from 'vitest'
import { PLAN } from '@/shared/net/plan'
import { CHAIN, CHECKS, FAULT_IDS, reachedNode, runCheck, settingsOf, WRONG_GATEWAY, type CheckId, type FaultId, type NodeId, type StopReason } from './faults'
import { START_OCTETS, addressOf } from './rooms'
import { FAULT_TEXT, nodeTexts, SCREEN } from '../texts/faults'

const run = (fault: FaultId, check: CheckId) => runCheck(check, settingsOf(fault))

describe('лаборатория ошибок', () => {
  it.each<[FaultId, CheckId, NodeId | null, StopReason | null]>([
    ['none', 'ping', null, null],
    ['none', 'site', null, null],
    ['gateway', 'ping', 'pc', 'no-gateway'],
    ['gateway', 'site', 'pc', 'no-gateway'],
    ['dns', 'ping', null, null],
    ['dns', 'site', 'pc', 'no-dns'],
    ['vlan', 'ping', 'port', 'tag-mismatch'],
    ['vlan', 'site', 'port', 'tag-mismatch'],
    ['firewall', 'ping', 'firewall', 'dropped'],
    ['firewall', 'site', 'firewall', 'dropped'],
  ])('%s, %s: обрыв на %s', (fault, check, node, reason) => {
    const result = run(fault, check)
    expect(result).toMatchObject({ stoppedAt: node, reason })
    // Последний шаг - это и есть место остановки, дальше пакет не рисуют.
    expect(result.steps.at(-1)).toMatchObject({ node: node ?? 'pc', stop: reason })
    expect(result.steps.slice(0, -1).every((step) => step.stop === null)).toBe(true)
  })

  it('исправный пакет проходит всю цепочку и возвращается', () => {
    const { steps } = run('none', 'ping')
    expect(steps.map((step) => step.node)).toEqual([...CHAIN, 'pc'])
    expect(reachedNode(run('none', 'ping'), 0)).toBe(0)
    expect(reachedNode(run('none', 'ping'), steps.length - 1)).toBe(CHAIN.length - 1)
  })

  it('сайт сначала спрашивает адрес у роутера, ping этого не делает', () => {
    expect(run('none', 'site').steps.slice(0, 4).map((step) => [step.node, step.cargo])).toEqual([
      ['pc', 'question'],
      ['port', 'question'],
      ['router', 'question'],
      ['pc', 'address'],
    ])
    expect(run('none', 'ping').steps.some((step) => step.cargo === 'question')).toBe(false)
  })

  it('с неверным шлюзом имя всё равно находится: DNS живёт в той же сети', () => {
    expect(run('gateway', 'site').steps.some((step) => step.cargo === 'address')).toBe(true)
    // За «неправильным» шлюзом никого нет, иначе объяснение про тишину неверно.
    expect(Object.values(START_OCTETS).map(addressOf)).not.toContain(WRONG_GATEWAY)
  })

  it('экран компьютера говорит то же, что и схема', () => {
    for (const fault of FAULT_IDS) {
      for (const check of CHECKS) {
        const result = run(fault, check)
        const screen = SCREEN[fault][check]
        expect(screen.ok).toBe(result.stoppedAt === null)
        if (check === 'site') {
          // Адрес в скобках Windows пишет, только когда имя удалось превратить в адрес.
          const resolved = result.steps.some((step) => step.cargo === 'address')
          expect(screen.windows.join(' ').includes(`[${PLAN.siteAddress}]`)).toBe(resolved)
          expect(screen.windows.join(' ').includes('could not find host')).toBe(!resolved)
        }
      }
    }
    expect(SCREEN.gateway.ping.windows).toEqual([`Reply from ${PLAN.laptopAddress}: Destination host unreachable.`])
    expect(SCREEN.firewall.ping.windows).toEqual(['Request timed out.'])
  })

  it('у каждой поломки есть починка, а на схеме помечен виноватый узел', () => {
    const broken = (fault: FaultId) => nodeTexts(settingsOf(fault)).filter((node) => node.lines.some((line) => line.bad)).map((node) => node.id)
    expect(broken('none')).toEqual([])
    expect(broken('gateway')).toEqual(['pc'])
    expect(broken('dns')).toEqual(['pc'])
    expect(broken('vlan')).toContain('port')
    expect(broken('firewall')).toEqual(['firewall'])
    for (const fault of FAULT_IDS) {
      expect(FAULT_TEXT[fault].fix.length > 0).toBe(fault !== 'none')
      // Подписи узла различаются: по ним React отличает строки, а значения бывают одинаковые (шлюз и DNS - один адрес).
      for (const { lines } of nodeTexts(settingsOf(fault))) expect(new Set(lines.map((line) => line.label ?? line.value)).size).toBe(lines.length)
    }
  })
})
