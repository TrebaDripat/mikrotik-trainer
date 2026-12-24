import { ifaceById, visibleIfaces } from '@/core/router/edit'
import { inRange, ping, scan } from '@/core/sim/tools'
import { liveAddresses, worldOf } from '@/core/sim/world'
import { PLAN } from '@/shared/net/plan'
import type { WindowDef } from '../../engine/types'
import { masterOf } from '../matcher'
import { ifaceOptions } from '../options'
import { milliseconds } from './ping'

export const ipScanWindow: WindowDef = {
  id: 'ip-scan',
  title: 'IP Scan',
  size: { w: 640, h: 340 },
  about: 'Перекличка в сети: роутер обходит адреса по очереди и записывает, кто отозвался. Так находят камеру, у которой забыли адрес, и чужое устройство, которого в списке быть не должно. На самых простых моделях вроде hAP lite этого пункта нет.',
  winbox4: 'Тот же пункт Tools > IP Scan.',
  tabs: [],
  tool: {
    fields: [
      { kind: 'select', key: 'iface', label: 'Interface', options: (ctx) => ifaceOptions(ctx), hint: 'В какой сети искать: мост для офиса, VLAN гостей для гостей.' },
      { kind: 'text', key: 'range', label: 'Address Range', optional: true, hint: `Какие адреса обойти, например ${PLAN.lanNetwork}. Пусто — сеть, в которой стоит адрес самого роутера на этом интерфейсе.` },
    ],
    create: ({ config, version }) => ({ iface: visibleIfaces(config, version).toSorted((a, b) => a.name.localeCompare(b.name))[0]?.id ?? '', range: '' }),
    refuse: (draft, ctx) => {
      const ifaceId = String(draft.iface)
      const range = String(draft.range).trim()
      const info = (text: string) => ({ kind: 'info' as const, text })
      if (!ifaceById(ctx.config, ifaceId)) return info('Выбери Interface: в какой сети искать.')
      if (range !== '' && inRange(range, PLAN.lanGateway) === null) return { kind: 'error', text: "Couldn't start IP Scan - Address Range: IP address range expected! (6)" }
      const master = masterOf(ctx, ifaceId)
      if (master !== null) return info(`Этот порт лежит внутри моста, адреса у роутера на нём нет. Выбери сам мост: он видит всех, кто воткнут в его порты.`)
      if (range === '' && !liveAddresses(worldOf(ctx.config, ctx.version)).some((item) => item.ifaceId === ifaceId)) return info('На этом интерфейсе у роутера нет адреса, и какую сеть обходить, он не знает. Впиши Address Range или выбери другой интерфейс.')
      return null
    },
    columns: [
      { id: 'address', label: 'Address', width: 120 },
      { id: 'mac', label: 'MAC Address', width: 140 },
      { id: 'time', label: 'Time (ms)', width: 70, align: 'right' },
      { id: 'dns', label: 'DNS', width: 80 },
      { id: 'snmp', label: 'SNMP', width: 60 },
      { id: 'netbios', label: 'Netbios', width: 90 },
    ],
    pause: 550,
    after: 'stop',
    rows: (draft, ctx) => {
      const world = worldOf(ctx.config, ctx.version)
      return scan(world, String(draft.iface), String(draft.range).trim()).map(({ ip, mac, hostId }) => {
        const { ms } = ping(world, ip)
        return { id: ip, cells: { address: ip, mac, time: ms === null ? '' : milliseconds(ms).replace(' ms', ''), dns: '', snmp: '', netbios: hostId === 'laptop' ? 'LAPTOP' : '' } }
      })
    },
    summary: (rows) => (rows.length === 0 ? [] : [`${rows.length} item${rows.length === 1 ? '' : 's'}`]),
    empty: 'Выбери Interface и нажми Start. Свой адрес роутер в список не пишет. Имена есть не у всех, поэтому сверяй MAC-адрес с наклейкой на устройстве.',
    nothing: 'Никто не отозвался. Либо в этой сети пусто, либо у устройств адреса из другой сети: попробуй вписать Address Range пошире.',
  },
}
