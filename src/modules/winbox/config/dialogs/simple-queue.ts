import { addItem, findItem, ifaceById, updateItem, visibleIfaces } from '@/core/router/edit'
import { parseSpeed, speedText, UNLIMITED } from '@/core/router/speed'
import type { SimpleQueue } from '@/core/router/types'
import { networkOf } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { grey } from '../grey'
import { expected } from '../matcher'
import { freeName, itemTitle, itemWhat, nameError, newId } from '../records'

type QueueDraft = Omit<SimpleQueue, 'id'>

/** Target для показа: интерфейс хранится по id, адрес и сеть - как есть. */
export const targetName = ({ config }: Pick<Ctx, 'config'>, target: string): string => ifaceById(config, target)?.name ?? target

/** Что записать в настройки: id интерфейса, адрес или сеть. null - ни то, ни другое. */
function parseTarget({ config, version }: Ctx, text: string): string | null {
  const clean = text.trim()
  const iface = visibleIfaces(config, version).find((item) => item.name === clean)
  if (iface) return iface.id
  const net = networkOf(clean)
  return net === null ? null : clean.includes('/') ? net : clean
}

const SPEED = `Сколько бит в секунду. ${PLAN.guestSpeed} — десять мегабит, 512k — полмегабита, ${UNLIMITED} — без ограничения. Без буквы это просто биты: 10 — почти ноль.`
const BURST = 'Разрешить короткий разгон выше Max Limit, чтобы страницы открывались живее.'

export const simpleQueueDialog = defineDialog<QueueDraft>({
  id: 'simple-queue',
  title: (_draft, { config }, itemId) => itemTitle('Simple Queue', config.queues, itemId),
  collection: 'queues',
  about: 'Одна очередь: за кем следить и какую скорость ему дать. На роутере поля скорости стоят двумя колонками, Target Upload и Target Download, а здесь — друг под другом.',
  winbox4: 'То же место: Queues > Simple Queues, кнопка New.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя для себя. По нему очередь находят в списке.' },
        { kind: 'text', key: 'target', label: 'Target', hint: `За кем следить: адрес, целая сеть или имя интерфейса. Одна очередь на сеть ${PLAN.guestNetwork} делит скорость на всех, кто в ней.` },
        { kind: 'closed', key: 'dst', label: 'Dst.', hint: 'Считать только трафик к этому адресу или через этот интерфейс. Пусто — весь.' },
        { kind: 'divider', key: 'line-1' },
        { kind: 'text', key: 'uploadLimit', label: 'Target Upload, Max Limit', hint: `Сколько Target отправляет. ${SPEED}` },
        { kind: 'text', key: 'downloadLimit', label: 'Target Download, Max Limit', hint: `Сколько Target получает: скачивание, видео, страницы. ${SPEED}` },
        { kind: 'divider', key: 'line-2' },
        grey('burstLimit', 'Burst Limit', UNLIMITED, BURST),
        grey('burstThreshold', 'Burst Threshold', UNLIMITED, 'Пока средняя скорость ниже этой, разгон разрешён.'),
        grey('burstTime', 'Burst Time', '0 s', 'За сколько секунд считать среднюю скорость. Ноль — разгона нет.'),
        { kind: 'closed', key: 'time', label: 'Time', hint: 'В какие часы и дни очередь работает. Например, только в рабочее время.' },
      ],
    },
    {
      id: 'advanced',
      label: 'Advanced',
      fields: [
        { kind: 'closed', key: 'packetMarks', label: 'Packet Marks', hint: 'Следить не за всеми пакетами, а за помеченными в Firewall > Mangle. Так отделяют, например, звонки.' },
        grey('limitAt', 'Limit At', UNLIMITED, 'Скорость, которую очередь получит даже в тесноте. Имеет смысл, когда очереди вложены одна в другую.'),
        grey('priority', 'Priority', '8', 'Кого обслужить раньше: 1 — самый важный, 8 — последний. Работает только у вложенных очередей.'),
        grey('bucketSize', 'Bucket Size', '0.100', 'Насколько большой рывок скорости простить.'),
        grey('queueType', 'Queue Type', 'default-small', 'Как очередь раздаёт места внутри себя. Тип PCQ делит скорость поровну между всеми адресами.'),
        grey('parent', 'Parent', 'none', 'Общая очередь, внутри которой живёт эта. Так делят канал по отделам.'),
      ],
    },
    { id: 'statistics', label: 'Statistics', stub: 'Сколько прошло через очередь и сколько пакетов она выбросила. Если ноль, когда гость качает файл, трафик идёт мимо.' },
    { id: 'traffic', label: 'Traffic', stub: 'График скорости прямо сейчас. Полка на уровне Max Limit значит, что очередь работает.' },
    { id: 'total', label: 'Total', stub: 'Общий лимит на отправку и скачивание вместе. Обычно хватает двух отдельных на General.' },
    { id: 'total-statistics', label: 'Total Statistics', stub: 'Та же статистика, но для общего лимита с вкладки Total.' },
  ],
  create: ({ config }) => ({ name: freeName(config.queues, 'queue'), target: '', uploadLimit: UNLIMITED, downloadLimit: UNLIMITED, disabled: false, comment: '' }),
  load: (itemId, ctx) => {
    const queue = findItem(ctx.config, 'queues', itemId)
    if (!queue) return null
    const { id: _id, ...draft } = queue
    return { ...draft, target: targetName(ctx, queue.target), uploadLimit: queue.uploadLimit || UNLIMITED, downloadLimit: queue.downloadLimit || UNLIMITED }
  },
  validate: (draft, ctx, itemId) => {
    const what = itemWhat('Simple Queue', ctx.config.queues, itemId)
    if (draft.target.trim() === '') return `Couldn't ${what} - missing value(s) of argument(s) target (6)`
    if (parseTarget(ctx, draft.target) === null) return expected('Target', 'ip address')
    if (parseSpeed(draft.uploadLimit) === null || parseSpeed(draft.downloadLimit) === null) return expected('Max Limit', 'integer')
    return nameError('Simple Queue', ctx.config.queues, itemId, draft.name)
  },
  save: (draft, ctx, itemId) => {
    const limit = (text: string) => speedText(parseSpeed(text) ?? 0)
    const queue: QueueDraft = { ...draft, name: draft.name.trim(), target: parseTarget(ctx, draft.target) ?? '', uploadLimit: limit(draft.uploadLimit), downloadLimit: limit(draft.downloadLimit) }
    if (itemId !== null) return { config: updateItem(ctx.config, 'queues', itemId, queue), itemId }
    const id = newId(ctx.config, 'queue')
    return { config: addItem(ctx.config, 'queues', { ...queue, id }), itemId: id }
  },
  buttons: [
    { id: 'reset-counters', label: 'Reset Counters', run: { stub: 'Обнуляет счётчики этой очереди. Удобно, чтобы проверить, попадает ли в неё трафик.' } },
    { id: 'torch', label: 'Torch', run: { stub: 'Живой трафик того, за кем следит очередь: куда и с какой скоростью.' } },
  ],
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
