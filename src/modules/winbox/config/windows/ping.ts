import { worldOf, type World } from '@/core/sim/world'
import { askName } from '@/core/sim/path'
import { ping } from '@/core/sim/tools'
import { parseIp } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import type { WbMessage } from '@/store/winbox'
import type { Ctx, FieldDef, WindowDef } from '../../engine/types'

const worldIn = ({ config, version }: Ctx): World => worldOf(config, version)
const text = (value: unknown) => String(value ?? '').trim()

/** Имя сайта WinBox 3 превращает в адрес сам, через компьютер, на котором он запущен. У нас это ноутбук. */
export const addressOf = (target: string) => (target.toLowerCase() === PLAN.siteName ? PLAN.siteAddress : target)

/** Годится ли то, что вписали в Ping To и Traceroute To. */
export function targetRefusal(value: unknown, ctx: Ctx): WbMessage | null {
  const target = text(value)
  const info = (message: string): WbMessage => ({ kind: 'info', text: message })
  if (target === '') return info(`Впиши, кого проверяем: адрес, например ${PLAN.publicDns}, или имя ${PLAN.siteName}.`)
  if (parseIp(target) !== null) return null
  if (target.toLowerCase() !== PLAN.siteName) return info(`Такого имени в учебной сети нет. Есть сайт ${PLAN.siteName}, а остальным впиши IP-адрес.`)
  if (askName(worldIn(ctx), 'laptop').trouble === null) return null
  return info(`Имя в адрес переводит не роутер, а твой компьютер, на котором открыт WinBox. Сейчас у него это не вышло. Впиши адрес сайта цифрами: ${PLAN.siteAddress}.`)
}

export const TIMEOUT: FieldDef = { kind: 'info', key: 'timeout', label: 'Timeout', value: () => '1000 ms', hint: 'Сколько ждать каждый ответ. Секунды хватает почти всегда.' }
export const milliseconds = (ms: number | null) => (ms === null ? '' : `${ms} ms`)

export const pingWindow: WindowDef = {
  id: 'ping',
  title: 'Ping',
  size: { w: 640, h: 400 },
  about: `Роутер окликает адрес раз в секунду и пишет, отозвался ли тот и за сколько миллисекунд. Спрашивает сам роутер, а не компьютер человека: у роутера может отвечать, а у Марины нет. Молчание ещё не поломка: бывает, что устройство работает, но на ping не отвечает.`,
  diff: 'В настоящем окне на вкладке Advanced у v6 есть Routing Table, а в v7 на его месте VRF. Для обычной проверки они не нужны.',
  winbox4: 'Тот же пункт Tools > Ping. Имя сайта там переводит в адрес сам роутер, а не компьютер.',
  tabs: [],
  tool: {
    fields: [
      { kind: 'text', key: 'to', label: 'Ping To', hint: `Кого окликнуть. Идут от ближнего к дальнему: сам роутер ${PLAN.lanGateway}, устройство в офисе, шлюз провайдера ${PLAN.ispGateway}, потом ${PLAN.publicDns}. Где первый раз тишина, там и беда. Имя сайта переводит в адрес компьютер с WinBox, поэтому DNS роутера так не проверишь.` },
      { kind: 'closed', key: 'interface', label: 'Interface', hint: 'Через какой интерфейс отправлять. Обычно закрыто: дорогу роутер выбирает сам, по таблице маршрутов.' },
      { kind: 'text', key: 'count', label: 'Packet Count', optional: true, hint: 'Сколько раз окликнуть. Пусто — пока не нажмёшь Stop.' },
      TIMEOUT,
    ],
    create: () => ({ to: '', count: '' }),
    refuse: (draft, ctx) => {
      const count = text(draft.count)
      if (count !== '' && !/^[1-9]\d{0,3}$/.test(count)) return { kind: 'error', text: "Couldn't start Ping - Packet Count: integer value expected! (6)" }
      return targetRefusal(draft.to, ctx)
    },
    columns: [
      { id: 'seq', label: 'Seq #', width: 46, align: 'right' },
      { id: 'host', label: 'Host', width: 130 },
      { id: 'time', label: 'Time', width: 64, align: 'right' },
      { id: 'size', label: 'Reply Size', width: 72, align: 'right' },
      { id: 'ttl', label: 'TTL', width: 46, align: 'right' },
      { id: 'status', label: 'Status', width: 150 },
    ],
    pause: 700,
    after: 'repeat',
    rows: (draft, ctx, turn) => {
      const count = Number(text(draft.count) || Infinity)
      if (turn >= count) return []
      const reply = ping(worldIn(ctx), addressOf(text(draft.to)), turn)
      const answered = reply.status === ''
      return [{ id: `ping:${turn}`, cells: { seq: String(turn), host: reply.host, time: milliseconds(reply.ms), size: answered ? '50' : '', ttl: reply.ttl === null ? '' : String(reply.ttl), status: reply.status } }]
    },
    summary: (rows) => {
      if (rows.length === 0) return []
      const times = rows.filter((row) => row.cells.status === '').map((row) => parseInt(row.cells.time ?? '', 10))
      const lost = `${Math.round(((rows.length - times.length) / rows.length) * 100)}% packet loss`
      const total = [`${times.length} of ${rows.length} packets received`, lost]
      if (times.length === 0) return total
      const average = Math.round(times.reduce((sum, ms) => sum + ms, 0) / times.length)
      return [...total, `Min: ${Math.min(...times)} ms`, `Avg: ${average} ms`, `Max: ${Math.max(...times)} ms`]
    },
    empty: `Впиши адрес в Ping To и нажми Start. Пустой Status — ответ пришёл. timeout — за секунду никто не ответил. no route to host — у самого роутера нет дороги к этому адресу. host unreachable — дорога есть, а на том конце провода никто не отзывается.`,
    nothing: '',
  },
}
