import { describe, expect, it } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { runtimeOf } from '@/core/router/runtime'
import type { RosVersion } from '@/core/router/types'
import { MENU } from './menu'
import { VERSION_DIFF } from './version-diff'

const VERSIONS: RosVersion[] = ['v6', 'v7']
const row = (task: string) => VERSION_DIFF.find((item) => item.task === task)!

/** Сводка обещает ученику, что он увидит в макете: она не должна расходиться с самим макетом. */
describe('сводка «Что изменилось»', () => {
  it.each(VERSIONS)('пути начинаются с пункта, который есть в меню %s', (version) => {
    const labels = MENU[version].map((item) => item.label)
    const starts = VERSION_DIFF.flatMap((item) => [...item[version].matchAll(/([\w-]+) > /g)].map((match) => match[1]))
    expect(starts.length).toBeGreaterThan(1)
    for (const start of starts) expect(labels).toContain(start)
  })

  it('новое в v7 действительно появляется только там', () => {
    const labels = (version: RosVersion) => MENU[version].map((item) => item.label)
    for (const label of ['WiFi', 'WireGuard']) {
      expect(labels('v7')).toContain(label)
      expect(labels('v6')).not.toContain(label)
    }
    for (const label of ['Wireless', 'CAPsMAN']) {
      expect(labels('v6')).toContain(label)
      expect(labels('v7')).not.toContain(label)
    }
  })

  it.each(VERSIONS)('флаги маршрутов и срок аренды те же, что показывает макет в %s', (version) => {
    const config = stateAfter('dhcp', version)
    const flags = row('Флаги маршрутов')[version].split(', ')
    for (const route of runtimeOf(config, version).routes) expect(flags).toContain(route.flags)
    expect(row('Lease Time в DHCP Setup')[version]).toContain(config.dhcpServers[0]?.leaseTime)
  })
})
