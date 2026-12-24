import { ifaceName } from '@/core/router/edit'
import { applyDhcpSetup } from '@/core/router/presets'
import type { RosVersion } from '@/core/router/types'
import { formatIp, inCidr, networkOf, parseCidr, parseIp, parseRanges, subnetOf } from '@/shared/net/ip'
import { defineWizard } from '../../engine/define'
import type { Ctx, WizardPage } from '../../engine/types'
import { isIpList } from '../dialogs/dhcp-network'
import { addressOn, isDuration, LEASE_TIME } from '../dialogs/dhcp-server'
import { expected, masterOf } from '../matcher'
import { ifaceOptions } from '../options'

interface SetupDraft {
  iface: string
  network: string
  gateway: string
  pool: string
  dns: string
  lease: string
}

/** Порядок страниц: он нужен шагам wizardNext в квестах. */
export const DHCP_SETUP_PAGES = ['iface', 'network', 'gateway', 'pool', 'dns', 'lease']

/** Адрес роутера на выбранном интерфейсе, без маски. */
const routerIp = (ctx: Ctx, ifaceId: string) => addressOn(ctx, ifaceId)?.address.split('/')[0] ?? ''

/** Вся сеть, кроме занятых адресов: если роутер стоит посередине, получится два куска. */
function poolWithout(network: string, busy: string[]): string {
  const cidr = parseCidr(network)
  if (!cidr) return ''
  const { first, last } = subnetOf(cidr.ip, cidr.prefix)
  const stops = [...new Set(busy.map(parseIp))].filter((ip) => ip !== null && ip >= first && ip <= last) as number[]
  const pieces: string[] = []
  let from = first
  for (const stop of [...stops.sort((a, b) => a - b), last + 1]) {
    if (from < stop) pieces.push(from === stop - 1 ? formatIp(from) : `${formatIp(from)}-${formatIp(stop - 1)}`)
    from = stop + 1
  }
  return pieces.join(',')
}

/** Страница DNS есть в обеих версиях, но фраза на ней разная. */
const dnsPage = (version: RosVersion, text: string, more = ''): WizardPage<SetupDraft> => ({
  id: 'dns',
  text,
  field: { kind: 'text', key: 'dns', label: 'DNS Servers', versions: [version], hint: `Кого устройства будут спрашивать, какой адрес у сайта. Мастер подставляет серверы, которыми пользуется сам роутер.${more}` },
  when: (_draft, ctx) => ctx.version === version,
  enter: (draft, ctx) => ({ ...draft, dns: ctx.runtime.dnsServers.join(',') }),
  validate: (draft) => (isIpList(draft.dns) ? null : expected('DNS Servers', 'ip address')),
})

const compact = (text: string) => text.replaceAll(' ', '')

export const dhcpSetupWizard = defineWizard<SetupDraft>({
  id: 'dhcp-setup',
  title: 'DHCP Setup',
  about: 'Мастер раздачи адресов. Спрашивает, где, какую сеть и на какой срок раздавать, а в конце сам создаёт сервер, сеть и пул.',
  create: (ctx) => ({ iface: ifaceOptions(ctx)[0]?.value ?? '', network: '', gateway: '', pool: '', dns: '', lease: LEASE_TIME[ctx.version] }),
  pages: [
    {
      id: 'iface',
      text: 'Select interface to run DHCP server on',
      field: { kind: 'select', key: 'iface', label: 'DHCP Server Interface', options: (ctx) => ifaceOptions(ctx), hint: 'Где раздавать адреса. Если порты собраны в мост, выбирай сам мост, а не порт в нём.' },
      validate: (draft, ctx) => {
        if (masterOf(ctx, draft.iface) !== null) return 'can not run on slave interface'
        if (ctx.config.dhcpServers.some((server) => server.ifaceId === draft.iface)) return 'server or relay with such interface already exists'
        return null
      },
    },
    {
      id: 'network',
      text: 'Select network for DHCP addresses',
      field: { kind: 'text', key: 'network', label: 'DHCP Address Space', hint: 'Сеть, из которой раздаём. Мастер берёт её из адреса интерфейса. Если здесь 0.0.0.0/0, адреса у интерфейса нет: вернись кнопкой Back или сначала назначь его в IP > Addresses.' },
      enter: (draft, ctx) => ({ ...draft, network: networkOf(addressOn(ctx, draft.iface)?.address ?? '') ?? '0.0.0.0/0' }),
      validate: (draft, ctx) => {
        if (networkOf(draft.network) !== draft.network || draft.network === '0.0.0.0/0') return expected('DHCP Address Space', 'network address')
        if (inCidr(routerIp(ctx, draft.iface), draft.network)) return null
        // Это не ошибка WinBox, а граница тренажёра: страницы DHCP Relay у нас нет.
        return `У ${ifaceName(ctx.config, draft.iface)} нет адреса из сети ${draft.network}. Настоящий WinBox здесь спросит про DHCP Relay — раздачу через ещё один роутер. В тренажёре её нет, а в жизни это чаще всего опечатка в адресе.`
      },
    },
    {
      id: 'gateway',
      text: 'Select gateway for given network',
      field: { kind: 'text', key: 'gateway', label: 'Gateway for DHCP Network', hint: 'Кому устройства отдают всё, что идёт за пределы сети. Обычно это сам роутер.' },
      enter: (draft, ctx) => ({ ...draft, gateway: routerIp(ctx, draft.iface) }),
      validate: (draft) => (parseIp(draft.gateway) === null ? expected('Gateway for DHCP Network', 'ip address') : null),
    },
    {
      id: 'pool',
      text: 'Select pool of ip addresses given out by DHCP server',
      field: { kind: 'text', key: 'pool', label: 'Addresses to Give Out', hint: 'Какие адреса раздавать: первый и последний через дефис. Мастер предлагает всю сеть, кроме адреса роутера.' },
      enter: (draft, ctx) => ({ ...draft, pool: poolWithout(draft.network, [routerIp(ctx, draft.iface), draft.gateway]) }),
      validate: (draft) => {
        const ranges = parseRanges(draft.pool)
        if (ranges === null) return expected('Addresses to Give Out', 'ip address')
        return ranges.every(({ from, to }) => inCidr(formatIp(from), draft.network) && inCidr(formatIp(to), draft.network)) ? null : 'invalid address pool'
      },
    },
    dnsPage('v6', 'Select DNS servers'),
    dnsPage('v7', 'Select DNS servers (leave empty to use servers from DNS settings)', ' В самых новых v7 перед этим может появиться ещё вопрос Send DNS: галочку там оставляют включённой.'),
    {
      id: 'lease',
      text: 'Select lease time',
      field: {
        kind: 'text',
        key: 'lease',
        label: 'Lease Time',
        hint: 'На сколько выдают адрес: часы, минуты, секунды. Пока устройство в сети, оно продлевает срок само.',
        diff: 'В v6 мастер предлагает 00:10:00, в свежих v7 — 00:30:00.',
      },
      validate: (draft) => (isDuration(draft.lease) ? null : expected('Lease Time', 'time')),
    },
  ],
  finish: (draft, ctx) =>
    applyDhcpSetup(ctx.config, { ifaceId: draft.iface, network: draft.network, gateway: draft.gateway.trim(), pool: compact(draft.pool), dns: compact(draft.dns), leaseTime: draft.lease.trim() }),
  doneText: 'Setup has completed successfully',
})
