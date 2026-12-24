import { describe, expect, it } from 'vitest'
import { stateAfter, stateBefore } from '@/core/router/presets'
import type { RouterConfig } from '@/core/router/types'
import { runProbe } from '../evaluate'
import { routerCare } from './router-care'

const ntp = (patch: Partial<RouterConfig['ntp']>) => (config: RouterConfig): RouterConfig => ({ ...config, ntp: { ...config.ntp, ...patch } })

describe.each(['v6', 'v7'] as const)('уход за роутером в %s', (version) => {
  const done = stateAfter('care', version)
  const probe = (config: RouterConfig) => runProbe('router-care', config, version)

  it('появляется, когда за роутером начали ухаживать', () => {
    expect(routerCare.applies(stateBefore('care', version), version)).toBe(false)
    expect(routerCare.applies(done, version)).toBe(true)
  })

  it('всё на месте', () => {
    expect(probe(done)).toMatchObject({ ok: true, fix: null, summary: expect.stringContaining('office-copy.backup') })
    expect(probe(done).hops.map((hop) => hop.node)).toEqual(['router', 'internet', 'router'])
  })

  it.each<[string, (config: RouterConfig) => RouterConfig, RegExp]>([
    ['нет копии', (config) => ({ ...config, files: [] }), /Files > Backup/],
    ['часы не сверяются', ntp({ enabled: false }), /Enabled/],
    ['сервер не вписан', ntp({ servers: [] }), /pool[.]ntp[.]org/],
    ['сервер внутри сети', ntp({ servers: ['192.168.88.50'] }), /из интернета/],
    ['имя узнать не у кого', (config) => ({ ...config, dhcpClients: config.dhcpClients.map((client) => ({ ...client, usePeerDns: false })) }), /IP > DNS/],
    ['нет интернета', (config) => ({ ...config, dhcpClients: [] }), /DHCP Client/],
    ['RouterOS старая', (config) => ({ ...config, firmware: { system: 'old', boot: 'old' } }), /Check For Updates/],
    ['скачана, но не установлена', (config) => ({ ...config, firmware: { system: 'downloaded', boot: 'old' } }), /Reboot/],
    ['загрузчик старый', (config) => ({ ...config, firmware: { system: 'new', boot: 'old' } }), /Upgrade/i],
    ['загрузчик ждёт', (config) => ({ ...config, firmware: { system: 'new', boot: 'staged' } }), /Reboot/],
  ])('%s', (_name, change, fix) => {
    expect(probe(change(done))).toMatchObject({ ok: false, stoppedAt: 'router', fix: expect.stringMatching(fix) })
  })

  it('первым называет то, чего не хватает раньше', () => {
    expect(probe({ ...done, files: [], ntp: { enabled: false, servers: [] }, firmware: { system: 'old', boot: 'old' } }).fix).toContain('Backup')
  })
})
