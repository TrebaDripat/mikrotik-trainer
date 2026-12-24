import { ifaceById, visibleIfaces } from '@/core/router/edit'
import { flowsOf, type Flow } from '@/core/sim/flows'
import { WAN } from '@/core/sim/path'
import { worldOf } from '@/core/sim/world'
import { PLAN } from '@/shared/net/plan'
import type { Ctx, Row, WindowDef } from '../../engine/types'
import { ifaceOptions } from '../options'

const PROTOCOL = { tcp: '6 (tcp)', udp: '17 (udp)' }

export function rate(bits: number): string {
  if (bits >= 1_000_000) return `${(bits / 1_000_000).toFixed(1)} Mbps`
  return bits >= 1_000 ? `${(bits / 1_000).toFixed(1)} kbps` : `${bits} bps`
}
/** Обратно из ячейки в число: итог считаем по тому, что на экране. */
const bitsOf = (cell = '') => parseFloat(cell) * (cell.endsWith('Mbps') ? 1_000_000 : cell.endsWith('kbps') ? 1_000 : 1)

/** Скорость живая: каждую секунду чуть другая. */
const wobble = (bits: number, turn: number, index: number) => Math.round(bits * (1 + [0, 0.06, -0.04, 0.02, -0.07, 0.03][(turn + index) % 6]!))

/** Что видно на выбранном интерфейсе. Src - та сторона, что за интерфейсом: в офисе это устройство, у провайдера - сайт. */
function seenOn(ifaceId: string, flow: Flow, ctx: Ctx): { src: string; dst: string; vlan: string; tx: number; rx: number } | null {
  const inside = `${flow.src}:${flow.srcPort}`
  const outside = `${flow.dst}:${flow.dstPort}`
  if (ifaceId === WAN) {
    // Шлюз не отозвался: пакет так и остался ждать его MAC, в кабель ничего не ушло.
    if (flow.sentFrom === null || flow.state === 'astray') return null
    // Снаружи виден только адрес, с которым пакет вышел: после NAT это адрес роутера.
    return { src: outside, dst: `${flow.sentFrom}:${flow.inbound ? PLAN.forwardOuterPort : flow.srcPort}`, vlan: '', tx: flow.up, rx: flow.down }
  }
  if (flow.inbound && flow.state === 'stuck') return null
  const service = ifaceById(ctx.config, flow.ifaceId)
  const tagged = service?.kind === 'vlan' && service.parentId === ifaceId
  if (ifaceId !== flow.ifaceId && ifaceId !== flow.portId && !tagged) return null
  return { src: inside, dst: outside, vlan: tagged ? String(service.vlanId) : '', tx: flow.down, rx: flow.up }
}

function torchRows(ifaceId: string, ctx: Ctx, turn: number): Row[] {
  const seen = flowsOf(worldOf(ctx.config, ctx.version)).flatMap((flow) => {
    const view = seenOn(ifaceId, flow, ctx)
    return view ? [{ flow, ...view }] : []
  })
  return seen
    .sort((a, b) => b.tx + b.rx - a.tx - a.rx)
    .map(({ flow, src, dst, vlan, tx, rx }, index) => ({
      id: flow.id,
      cells: { eth: '800 (ip)', protocol: PROTOCOL[flow.protocol], src, dst, vlan, tx: rate(wobble(tx, turn, index)), rx: rate(wobble(rx, turn, index)) },
    }))
}

export const torchWindow: WindowDef = {
  id: 'torch',
  title: 'Torch',
  size: { w: 780, h: 340 },
  about: 'Фонарик: светит на один интерфейс и показывает, кто через него сейчас гонит трафик и с какой скоростью. На мосту Src. — это компьютер человека. Tx Rate — сколько роутер ему отдаёт, то есть он качает. Rx Rate — сколько роутер от него получает, то есть он отправляет.',
  winbox4: 'Тот же пункт Tools > Torch, есть и кнопка Torch в полосе справа у выбранного интерфейса.',
  tabs: [],
  tool: {
    fields: [
      { kind: 'select', key: 'iface', label: 'Interface', options: (ctx) => ifaceOptions(ctx), hint: 'Куда светить. Ищешь, кто съел интернет, — выбирай мост или VLAN гостей: там видны адреса устройств. На порту провайдера после NAT у всех один адрес, адрес роутера.' },
      { kind: 'info', key: 'entryTimeout', label: 'Entry Timeout', value: () => '00:00:03', hint: 'Через сколько убрать строку, если разговор затих.' },
      { kind: 'info', key: 'collect', label: 'Collect', value: () => 'Src. Address, Dst. Address, Port, Protocol, VLAN Id', hint: 'По каким признакам делить трафик на строки. В настоящем окне это галочки: сними лишние, и строк станет меньше. В тренажёре всё уже отмечено.' },
    ],
    create: ({ config, version }) => ({ iface: visibleIfaces(config, version).toSorted((a, b) => a.name.localeCompare(b.name))[0]?.id ?? '' }),
    refuse: (draft) => (draft.iface ? null : { kind: 'info', text: 'Выбери Interface: Torch смотрит только на один интерфейс за раз.' }),
    columns: [
      { id: 'eth', label: 'Eth. Protocol', width: 78 },
      { id: 'protocol', label: 'Protocol', width: 60 },
      { id: 'src', label: 'Src.', width: 148 },
      { id: 'dst', label: 'Dst.', width: 148 },
      { id: 'vlan', label: 'VLAN Id', width: 52, align: 'right' },
      { id: 'tx', label: 'Tx Rate', width: 76, align: 'right' },
      { id: 'rx', label: 'Rx Rate', width: 76, align: 'right' },
    ],
    pause: 900,
    after: 'refresh',
    rows: (draft, ctx, turn) => torchRows(String(draft.iface), ctx, turn),
    summary: (rows) => {
      if (rows.length === 0) return []
      const total = (id: string) => rate(rows.reduce((sum, row) => sum + bitsOf(row.cells[id]), 0))
      return [`Total Tx: ${total('tx')}`, `Total Rx: ${total('rx')}`]
    },
    empty: 'Выбери Interface и нажми Start. Tx Rate — роутер отдаёт в эту сторону, Rx Rate — получает оттуда. Большой Tx у компьютера на мосту значит, что он много качает.',
    nothing: 'Тихо: через этот интерфейс сейчас никто ничего не гонит. Если жалуются, что интернета нет, это тоже ответ: пакеты до этого места не доходят.',
  },
}
