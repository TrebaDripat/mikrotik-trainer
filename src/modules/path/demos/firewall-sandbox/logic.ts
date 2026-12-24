/** Маленький firewall: правила сверху вниз, решает первое подошедшее, непойманное пропускается. */
export type Chain = 'input' | 'forward'
export type Zone = 'office' | 'guest' | 'wan'

export interface Probe {
  id: string
  name: string
  /** Кто и куда, словами. */
  path: string
  chain: Chain
  state: 'new' | 'established'
  from: Zone
  /** Куда выходит. У пакетов к самому роутеру выхода нет. */
  to?: Zone
  /** Что должно с ним стать в правильной сети. */
  want: 'accept' | 'drop'
}

export const PROBES: readonly Probe[] = [
  { id: 'reply', name: 'Ответ с сайта', path: 'интернет → ноутбук Марины', chain: 'forward', state: 'established', from: 'wan', to: 'office', want: 'accept' },
  { id: 'stranger', name: 'Чужой стучится в WinBox', path: 'интернет → роутер', chain: 'input', state: 'new', from: 'wan', want: 'drop' },
  { id: 'admin', name: 'Свой админ заходит в WinBox', path: 'офис → роутер', chain: 'input', state: 'new', from: 'office', want: 'accept' },
  { id: 'surf', name: 'Ноутбук открывает сайт', path: 'офис → интернет', chain: 'forward', state: 'new', from: 'office', to: 'wan', want: 'accept' },
  { id: 'guest', name: 'Гость лезет к камере', path: 'гости → офис', chain: 'forward', state: 'new', from: 'guest', to: 'office', want: 'drop' },
]

export interface Rule {
  id: string
  name: string
  chain: Chain
  /** Условие так, как его читают в списке правил. */
  when: string
  state?: Probe['state']
  from?: Zone
  to?: Zone
  action: 'accept' | 'drop'
  on: boolean
}

/** Порядок нарочно плохой: закрывающие правила стоят выше разрешающих, а сверху забытая дыра. */
export const START: readonly Rule[] = [
  { id: 'guest-all', name: 'Гостям можно всё, временно', chain: 'forward', when: 'от гостей', from: 'guest', action: 'accept', on: true },
  { id: 'drop-input', name: 'К роутеру больше никому', chain: 'input', when: 'любой', action: 'drop', on: true },
  { id: 'office-input', name: 'Своим можно к роутеру', chain: 'input', when: 'из офиса', from: 'office', action: 'accept', on: true },
  { id: 'replies', name: 'Ответы пропускать', chain: 'forward', when: 'established', state: 'established', action: 'accept', on: true },
  { id: 'drop-forward', name: 'Сквозь роутер больше никому', chain: 'forward', when: 'любой', action: 'drop', on: true },
  { id: 'office-out', name: 'Офису можно в интернет', chain: 'forward', when: 'из офиса в интернет', from: 'office', to: 'wan', action: 'accept', on: true },
]

const matches = (rule: Rule, probe: Probe) =>
  rule.chain === probe.chain && (!rule.state || rule.state === probe.state) && (!rule.from || rule.from === probe.from) && (!rule.to || rule.to === probe.to)

export interface Verdict {
  /** Номер сработавшего правила с нуля. null - не подошло ни одно, пакет пропущен. */
  caught: number | null
  action: 'accept' | 'drop'
  good: boolean
}

export function run(rules: readonly Rule[], probe: Probe): Verdict {
  const index = rules.findIndex((rule) => rule.on && matches(rule, probe))
  const action = rules[index]?.action ?? 'accept'
  return { caught: index < 0 ? null : index, action, good: action === probe.want }
}

/** Что пакет сделал с каждой строкой: другая цепочка, мимо, поймало, не дошёл. */
export type Mark = 'off' | 'chain' | 'miss' | 'hit' | 'unseen'

export function trace(rules: readonly Rule[], probe: Probe): Mark[] {
  const { caught } = run(rules, probe)
  return rules.map((rule, index) => {
    if (!rule.on) return 'off'
    if (rule.chain !== probe.chain) return 'chain'
    if (index === caught) return 'hit'
    return caught !== null && index > caught ? 'unseen' : 'miss'
  })
}

export function move(rules: readonly Rule[], index: number, by: -1 | 1): Rule[] {
  const next = [...rules]
  const [rule] = next.splice(index, 1)
  next.splice(index + by, 0, rule!)
  return next
}
