import { askTime } from '@/core/sim/extra/router-care'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { plain } from '../options'

interface ClockDraft {
  autodetect: boolean
  timeZone: string
}

const two = (n: number) => String(n).padStart(2, '0')
/** Сверенные часы показывают настоящее время, остальные отстали до 1970 года. */
const synced = (ctx: Ctx) => askTime(ctx).trouble === null
const now = (ctx: Ctx) => {
  if (!synced(ctx)) return { date: '1970-01-02', time: '03:14:07', offset: '+00:00' }
  const at = new Date()
  const minutes = -at.getTimezoneOffset()
  const size = Math.abs(minutes)
  return {
    date: `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`,
    time: [at.getHours(), at.getMinutes(), at.getSeconds()].map(two).join(':'),
    offset: `${minutes < 0 ? '-' : '+'}${two(Math.floor(size / 60))}:${two(size % 60)}`,
  }
}
/** Пояс того компьютера, за которым сидит ученик: его роутер и определил бы. */
const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone
const zoneNow = (ctx: Ctx) => (ctx.config.clock.autodetect && synced(ctx) ? here() : ctx.config.clock.timeZone)

/** Настройки одни на роутер: диалог открывается прямо из меню. */
export const clockDialog = defineDialog<ClockDraft>({
  id: 'clock',
  title: () => 'Clock',
  about: 'Часы роутера. По ним подписаны строки журнала и файлы, по ним же срабатывает расписание и проверяется срок сертификатов.',
  winbox4: 'То же место: System > Clock.',
  width: 320,
  tabs: [
    {
      id: 'time',
      label: 'Time',
      fields: [
        { kind: 'info', key: 'time', label: 'Time', value: (_draft, ctx) => now(ctx).time, hint: 'Время на роутере. Рукой его обычно не ставят: в тренажёре поле только для чтения.' },
        { kind: 'info', key: 'date', label: 'Date', value: (_draft, ctx) => now(ctx).date, hint: 'Дата. 1970 год значит, что времени роутер не знает: у большинства моделей нет батарейки, и после выключения часы начинают сначала.' },
        { kind: 'check', key: 'autodetect', label: 'Time Zone Autodetect', hint: 'Угадывать часовой пояс по внешнему адресу. Сними, если пояс определяется неверно: иначе после перезагрузки вернётся прежний.' },
        {
          kind: 'select',
          key: 'timeZone',
          label: 'Time Zone Name',
          options: (ctx) => plain(...new Set(['manual', zoneNow(ctx), here(), 'Europe/Kyiv', 'Europe/Warsaw', 'Europe/London', 'UTC'])),
          hint: 'Часовой пояс. Переход на летнее время роутер учтёт сам.',
        },
        { kind: 'info', key: 'gmtOffset', label: 'GMT Offset', value: (_draft, ctx) => now(ctx).offset, hint: 'На сколько пояс отличается от Гринвича. Считается сам.' },
        { kind: 'closed', key: 'dstActive', label: 'DST Active', hint: 'Действует ли сейчас летнее время.' },
      ],
    },
    { id: 'manual', label: 'Manual Time Zone', stub: 'Свой пояс с датами перевода часов. Нужен, только если твоего нет в списке.' },
  ],
  load: (_itemId, ctx) => ({ autodetect: ctx.config.clock.autodetect, timeZone: zoneNow(ctx) }),
  save: ({ autodetect, timeZone }, { config }) => ({ config: { ...config, clock: { autodetect, timeZone: autodetect ? config.clock.timeZone : timeZone } }, itemId: 'clock' }),
})
