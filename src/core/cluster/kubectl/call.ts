import type { Opts } from '@/core/shell/args'
import { table } from '@/core/shell/format'
import type { Ctx, Machine, Result } from '@/core/shell/types'
import { ABROAD, kindByName, type KindInfo } from '../kinds'
import { tick } from '../tick'
import type { Cluster } from '../types'

/** Общее для всех подкоманд kubectl: разбор слов, таблицы, ожидание. */

export interface Call {
  ctx: Ctx
  /** Ноутбук, на котором кластер уже догнал часы. */
  m: Machine
  c: Cluster
  opts: Opts
  /** Слова после подкоманды, без ключей. */
  words: string[]
  /** Что стоит после «--»; null - его не было. */
  tail: string[] | null
}
export type Handler = (call: Call) => Result

/** Кусок ответа и поток, в который он идёт. */
export type Said = ['out' | 'err', string]
interface Answer {
  c?: Cluster
  out?: string
  err?: string
  /** Когда важен другой порядок: предупреждение раньше ответа. */
  said?: Said[]
  code?: number
}

/**
 * Ответ вместе с новым состоянием: часы ноутбука идут за часами кластера.
 * На экране куски стоят в том порядке, в котором их печатал kubectl, а в файл и трубу потоки идут порознь.
 */
export function reply({ ctx, m, c: before }: Call, { c = before, out = '', err = '', said = [['out', out], ['err', err]], code }: Answer): Result {
  const only = (stream: Said[0]) => said.filter(([to]) => to === stream).map(([, text]) => text).join('')
  const mixed = ctx.tty && ctx.errTty !== false && only('out') !== '' && only('err') !== ''
  return { m: { ...m, now: Math.max(m.now, c.now), kube: c }, out: mixed ? said.map(([, text]) => text).join('') : only('out'), err: mixed ? '' : only('err'), code }
}
export const refuse = (call: Call, err: string, code = 1): Result => reply(call, { err, code })
export const absent = ({ many }: Pick<KindInfo, 'many'>, name: string) => `Error from server (NotFound): ${many} "${name}" not found\n`

/** Колонки kubectl: самая длинная ячейка и три пробела. */
export const grid = (rows: string[][]) => table(rows, { gap: 3 })

/** Возраст, как его пишет kubectl: 45s, 2m5s, 179m, 3h5m, 47h, 2d3h, 400d. */
export function age(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const [m, h, d] = [Math.floor(s / 60), Math.floor(s / 3600), Math.floor(s / 86_400)]
  const pair = (big: number, a: string, small: number, b: string) => (small === 0 ? `${big}${a}` : `${big}${a}${small}${b}`)
  if (s < 120) return `${s}s`
  if (m < 10) return pair(m, 'm', s % 60, 's')
  if (m < 180) return `${m}m`
  if (h < 8) return pair(h, 'h', m % 60, 'm')
  if (h < 48) return `${h}h`
  if (d < 8) return pair(d, 'd', h % 24, 'h')
  return d < 730 ? `${d}d` : pair(Math.floor(d / 365), 'y', d % 365, 'd')
}
export const labelText = (labels: Record<string, string> = {}) => Object.entries(labels).map((pair) => pair.join('=')).sort().join(',') || '<none>'

function known(word: string): KindInfo | string {
  const info = kindByName(word)
  if (info) return info
  return ABROAD.test(word) ? `тренажёр: таких объектов в учебном кластере нет: ${word}\n` : `error: the server doesn't have a resource type "${word}"\n`
}

export interface Target {
  info: KindInfo
  /** null - все объекты этого вида. */
  name: string | null
}
/** «pods a b», «pod/a deploy/b», «pods,svc» -> список целей или готовая ошибка. */
export function targetsOf(words: string[]): Target[] | string {
  const list: Target[] = []
  if (words.some((word) => word.includes('/'))) {
    for (const word of words) {
      const [kind = '', name = ''] = word.split('/')
      if (!word.includes('/')) return "error: there is no need to specify a resource type as a separate argument when passing arguments in resource/name form (e.g. 'kubectl get resource/<resource_name>' instead of 'kubectl get resource resource/<resource_name>'\n"
      const info = known(kind)
      if (typeof info === 'string') return info
      list.push({ info, name })
    }
    return list
  }
  const [kinds = '', ...names] = words
  for (const word of kinds.split(',')) {
    const info = known(word)
    if (typeof info === 'string') return info
    if (names.length === 0) list.push({ info, name: null })
    for (const name of names) list.push({ info, name })
  }
  return list
}

/** Deployment из «deployment/api» или «deployment api». Возвращает имя или готовую ошибку. */
export function deploymentIn({ c, words }: Pick<Call, 'c' | 'words'>, verb: string): { name: string; rest: string[] } | { error: string } {
  const slash = words[0]?.includes('/')
  const used = slash ? 1 : 2
  if (words.length === 0) return { error: `error: required resource not specified\n` }
  const targets = targetsOf(words.slice(0, used))
  if (typeof targets === 'string') return { error: targets }
  const [target] = targets
  if (!target?.name) return { error: `error: resource(s) were provided, but no name was specified\n` }
  if (target.info.id !== 'deployments') return { error: `тренажёр: kubectl ${verb} здесь работает только с deployment\n` }
  if (!c.deployments.some((dep) => dep.name === target.name)) return { error: absent(target.info, target.name) }
  return { name: target.name, rest: words.slice(used) }
}

/** Отбор по меткам: app=api, app!=api, app. */
export function picker(text: string | undefined): (labels?: Record<string, string>) => boolean {
  const rules = (text ?? '').split(',').filter(Boolean).map((rule) => {
    const [, key = '', sign = '', value = ''] = /^([^=!]+)(==|!=|=)?(.*)$/.exec(rule) ?? []
    return { key, sign, value }
  })
  return (labels = {}) => rules.every(({ key, sign, value }) => (sign === '' ? key in labels : sign === '!=' ? labels[key] !== value : labels[key] === value))
}

/** Промотать время, пока не случится то, чего ждут. */
export function waitFor(c: Cluster, done: (c: Cluster) => boolean, limit: number): Cluster {
  let now = c
  while (!done(now) && now.now - c.now < limit) now = tick(now, 1000)
  return now
}
/** Долгого ожидания ученик не видит, поэтому говорим, сколько прошло. */
export function waited(ms: number): string {
  const seconds = Math.round(ms / 1000)
  const time = [seconds >= 60 ? `${Math.floor(seconds / 60)} мин` : '', seconds % 60 ? `${seconds % 60} с` : ''].filter(Boolean).join(' ')
  return seconds < 30 ? '' : `тренажёр: ожидание промотано, в кластере прошло ${time}\n`
}
