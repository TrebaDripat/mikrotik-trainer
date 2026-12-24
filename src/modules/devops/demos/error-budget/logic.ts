/** Бюджет ошибок на 30 дней: сколько можно не работать при такой цели и на что это уже ушло. */
const MONTH = 30 * 24 * 60

/** bad - сколько запросов из десяти тысяч могут быть плохими: целые числа, чтобы не ловить ошибки округления. */
export const GOALS = [
  { id: '99', text: '99 %', bad: 100 },
  { id: '99.5', text: '99,5 %', bad: 50 },
  { id: '99.9', text: '99,9 %', bad: 10 },
  { id: '99.95', text: '99,95 %', bad: 5 },
  { id: '99.99', text: '99,99 %', bad: 1 },
] as const
export type GoalId = (typeof GOALS)[number]['id']

export const budgetOf = (goal: GoalId) => (MONTH * GOALS.find(({ id }) => id === goal)!.bad) / 10_000

export interface Trouble {
  id: 'release' | 'db' | 'pay' | 'cert'
  name: string
  text: string
  /** Сколько минут длилось и какой доле запросов было плохо. */
  minutes: number
  share: number
  /** Чем закончить фразу «чиним то, что съело больше всего: …». */
  repair: string
}
export const TROUBLES: readonly Trouble[] = [
  { id: 'release', name: 'Плохая выкатка', text: '4 минуты, ошибка у каждого четвёртого', minutes: 4, share: 0.25, repair: 'выкатку, после которой пошли ошибки' },
  { id: 'db', name: 'База не отвечала', text: '12 минут, не работало ничего', minutes: 12, share: 1, repair: 'базу' },
  { id: 'pay', name: 'Сбоила оплата', text: 'час, не прошёл каждый десятый заказ', minutes: 60, share: 0.1, repair: 'оплату' },
  { id: 'cert', name: 'Истёк сертификат', text: '35 минут не мог войти никто', minutes: 35, share: 1, repair: 'продление сертификата' },
]
export type TroubleId = Trouble['id']

/** Во сколько минут полного простоя обошлась беда. */
export const costOf = ({ minutes, share }: Trouble) => minutes * share

export const happened = (ids: readonly TroubleId[]) => TROUBLES.filter(({ id }) => ids.includes(id))
export const spentOf = (ids: readonly TroubleId[]) => happened(ids).reduce((sum, trouble) => sum + costOf(trouble), 0)

/** 43.2 -> «43 мин 12 с», 432 -> «7 ч 12 мин». */
export function timeText(minutes: number): string {
  const seconds = Math.round(minutes * 60)
  const [hours, rest, left] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
  const parts = hours > 0 ? [`${hours} ч`, rest > 0 && `${rest} мин`] : [rest > 0 && `${rest} мин`, left > 0 && `${left} с`]
  return parts.filter(Boolean).join(' ') || '0 мин'
}

export type Decision = 'go' | 'careful' | 'stop'
/** Договор: есть бюджет - выкатываем, осталась четверть - осторожно, кончился - чиним. */
export function decide(budget: number, spent: number): Decision {
  if (spent >= budget) return 'stop'
  return budget - spent <= budget / 4 ? 'careful' : 'go'
}

export function told(goal: GoalId, ids: readonly TroubleId[]): string {
  const [budget, spent] = [budgetOf(goal), spentOf(ids)]
  const decision = decide(budget, spent)
  if (decision === 'stop') {
    const worst = happened(ids).reduce((a, b) => (costOf(b) > costOf(a) ? b : a))
    const over = `Перерасход ${timeText(spent - budget)}. Новое подождёт: сначала чиним то, что съело больше всего, — ${worst.repair}.`
    return goal === '99.99' ? `${over} При такой цели весь запас — ${timeText(budget)}, столько уходит, чтобы проснуться и открыть ноутбук.` : over
  }
  const left = timeText(budget - spent)
  if (decision === 'careful') return `Осталось ${left}, одна заминка съест всё. Выкатываем понемногу: сначала пяти покупателям из ста.`
  if (spent === 0) return 'Месяц без единой беды, запас цел. Можно рисковать: выкатывать чаще и пробовать новое.'
  if (goal === '99') return `Осталось ${left}, и о выкатках спорить не о чем. Только согласны ли покупатели, что магазин может лежать ${timeText(budget)} в месяц?`
  return `Осталось ${left}. Простой был, но в бюджет он укладывается, поэтому новая корзина едет сегодня.`
}
