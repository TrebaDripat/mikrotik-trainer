import { trace } from '@/core/sim/tools'
import { worldOf } from '@/core/sim/world'
import { PLAN } from '@/shared/net/plan'
import type { WindowDef } from '../../engine/types'
import { addressOf, targetRefusal, TIMEOUT } from './ping'

const WOBBLE = [0, 1, 0, 2, 1]

export const tracerouteWindow: WindowDef = {
  id: 'traceroute',
  title: 'Traceroute',
  size: { w: 720, h: 340 },
  about: 'Показывает дорогу по шагам: через какие роутеры идёт пакет и на каком месте следы пропадают. Обрыв сразу в первой строке — смотри свой роутер. Провайдер отвечает, а дальше тишина — звони провайдеру.',
  winbox4: 'Тот же пункт Tools > Traceroute.',
  tabs: [],
  tool: {
    fields: [
      { kind: 'text', key: 'to', label: 'Traceroute To', hint: `До кого показать дорогу, например ${PLAN.publicDns} или ${PLAN.siteName}. Сам роутер в списке не появится: первой строкой идёт тот, кому он отдал пакет.` },
      { kind: 'info', key: 'protocol', label: 'Protocol', value: () => 'icmp', hint: 'Какими пакетами щупать дорогу. icmp — те же, что у Ping.' },
      TIMEOUT,
    ],
    create: () => ({ to: '' }),
    refuse: (draft, ctx) => targetRefusal(draft.to, ctx),
    columns: [
      { id: 'hop', label: 'Hop', width: 38, align: 'right' },
      { id: 'host', label: 'Host', width: 120 },
      { id: 'loss', label: 'Loss', width: 52, align: 'right' },
      { id: 'sent', label: 'Sent', width: 44, align: 'right' },
      { id: 'last', label: 'Last', width: 62, align: 'right' },
      { id: 'avg', label: 'Avg.', width: 50, align: 'right' },
      { id: 'best', label: 'Best', width: 50, align: 'right' },
      { id: 'worst', label: 'Worst', width: 50, align: 'right' },
      { id: 'status', label: 'Status', width: 130 },
    ],
    pause: 600,
    after: 'refresh',
    rows: (draft, ctx, turn) =>
      trace(worldOf(ctx.config, ctx.version), addressOf(String(draft.to).trim())).map(({ host, ms, status }, index) => {
        const cells = { hop: String(index + 1), host, loss: ms === null ? '100%' : '0%', sent: String(turn + 1), status }
        if (ms === null) return { id: `hop:${index}`, cells: { ...cells, last: status === 'timeout' ? 'timeout' : '' } }
        const seen = Array.from({ length: turn + 1 }, (_, n) => ms + WOBBLE[(n + index) % WOBBLE.length]!)
        const average = seen.reduce((sum, value) => sum + value, 0) / seen.length
        return { id: `hop:${index}`, cells: { ...cells, last: `${seen.at(-1)} ms`, avg: average.toFixed(1), best: String(Math.min(...seen)), worst: String(Math.max(...seen)) } }
      }),
    summary: (rows) => (rows.length === 0 ? [] : [`${rows.length} item${rows.length === 1 ? '' : 's'}`]),
    empty: 'Впиши адрес и нажми Start. Каждая строка — роутер по дороге. Один молчащий узел в середине не беда, если следующие за ним отвечают: не все роутеры в интернете откликаются.',
    nothing: '',
  },
}
