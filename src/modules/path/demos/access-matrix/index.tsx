import { useState } from 'react'
import { motion } from 'framer-motion'
import { Building2, Cctv, Check, Globe, Smartphone, Wrench, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button } from '@/shared/ui'
import { firstPacket, GOALS, NETS, rulesOf, USUAL, type Cell, type GoalId, type NetId, type Rule } from './logic'

const ICON: Record<GoalId, LucideIcon> = { office: Building2, guest: Smartphone, camera: Cctv, admin: Wrench, internet: Globe }
const COLOUR: Record<GoalId, string> = { office: 'text-office', guest: 'text-guest', camera: 'text-ink-2', admin: 'text-ink-2', internet: 'text-wan' }
const nameOf = (id: GoalId) => GOALS.find((goal) => goal.id === id)!.name

const CHECKS: { from: NetId; to: GoalId; ask: string; passed: string; stopped: string }[] = [
  { from: 'guest', to: 'camera', ask: 'Гость открывает камеру', passed: 'Открылась. Метки разные, но роутер передал пакет.', stopped: 'Не открылась' },
  { from: 'office', to: 'camera', ask: 'Марина открывает камеру', passed: 'Открылась. Ответ камеры пропустило правило 1.', stopped: 'Не открылась' },
  { from: 'camera', to: 'office', ask: 'Взломанная камера лезет к бухгалтерии', passed: 'Достучалась до офиса.', stopped: 'Не достучалась' },
]

function ruleText({ kind, from, to }: Rule): string {
  if (kind === 'replies') return 'Ответы на запросы'
  if (kind === 'outside') return 'Новое из интернета'
  return `${nameOf(from!)} → ${to.map(nameOf).join(', ')}`
}

/** Матрица «кто к кому»: ученик закрывает клетки и видит, во что они превращаются в Firewall. */
export default function AccessMatrix() {
  const [denied, setDenied] = useState<readonly Cell[]>([])
  const [last, setLast] = useState<Cell | null>(null)
  const rules = rulesOf(denied)

  const toggle = (cell: Cell) => {
    setDenied(denied.includes(cell) ? denied.filter((other) => other !== cell) : [...denied, cell])
    setLast(cell)
  }
  const fill = (cells: readonly Cell[]) => {
    setDenied(cells)
    setLast(null)
  }

  const told = () => {
    if (last) {
      const [from, to] = last.split('>') as [NetId, GoalId]
      return denied.includes(last)
        ? `${nameOf(from)} → ${nameOf(to)}: закрыто. Обратная сторона от этого не меняется, у неё своя клетка.`
        : `${nameOf(from)} → ${nameOf(to)}: открыто. Запрета нет, и роутер сам передаст пакет.`
    }
    if (denied.length === 0) return 'Так выглядит сеть сразу после настройки VLAN: провода разделены, а через роутер открыто всё. Закрой гостям путь к камерам.'
    return 'Обычная раскладка: гостям оставлен интернет, камерам не нужен никто, а офис смотрит камеры и выходит в сеть.'
  }

  return (
    <div className="@container space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-[15px] text-ink-2">Слева кто идёт, сверху к кому. Щёлкни клетку.</p>
        <Button size="sm" className="min-h-9" onClick={() => fill([])}>Открыть всё</Button>
        <Button size="sm" className="min-h-9" onClick={() => fill(USUAL)}>Как обычно в офисе</Button>
      </div>

      <div className="grid items-start gap-5 @min-[820px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <table className="w-full table-fixed border-collapse">
          <caption className="sr-only">Кто к кому может пойти через роутер</caption>
          <thead>
            <tr>
              <th scope="col" className="w-[32%] @min-[560px]:w-[23%]">
                <span className="sr-only">Кто идёт</span>
              </th>
              {GOALS.map(({ id, name }) => {
                const Icon = ICON[id]
                return (
                  <th key={id} scope="col" className="pb-1 text-[13px] font-medium">
                    <Icon aria-hidden className={cx('mx-auto size-5', COLOUR[id])} />
                    <span className="sr-only @min-[560px]:not-sr-only">{name}</span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {NETS.map(({ id: from, name }) => {
              const Icon = ICON[from]
              return (
                <tr key={from}>
                  <th scope="row" className="py-1 pr-1 text-left text-[14px] font-medium @min-[560px]:text-[15px]">
                    <span className="flex items-center gap-1.5">
                      <Icon aria-hidden className={cx('size-5 shrink-0 max-[420px]:hidden', COLOUR[from])} />
                      {name}
                    </span>
                  </th>
                  {GOALS.map(({ id: to, name: goal }) => {
                    if (from === to)
                      return (
                        <td key={to} className="p-0.5 text-center text-ink-3" title="Внутри своей сети роутер не участвует">
                          —
                        </td>
                      )
                    const cell: Cell = `${from}>${to}`
                    const open = !denied.includes(cell)
                    const Mark = open ? Check : X
                    return (
                      <td key={to} className="p-0.5">
                        <button
                          type="button"
                          aria-label={`${name} → ${goal}: ${open ? 'открыто' : 'закрыто'}`}
                          onClick={() => toggle(cell)}
                          className={cx('grid h-10 w-full place-items-center rounded-md border transition-colors duration-150', open ? 'border-ok/40 bg-ok-soft text-ok hover:border-ok' : 'border-bad/40 bg-bad-soft text-bad hover:border-bad')}
                        >
                          <Mark aria-hidden className="size-5" strokeWidth={2.5} />
                        </button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>

        <section aria-label="Правила forward">
          <h4 className="text-[15px] font-semibold">Правила forward, сверху вниз</h4>
          <ol className="mt-1.5 divide-y divide-line border-y border-line text-[15px]">
            {rules.map((rule, index) => (
              <motion.li key={`${rule.kind}${rule.from}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="flex items-baseline gap-2 py-1.5">
                <span className="w-4 shrink-0 text-ink-2 tabular-nums">{index + 1}</span>
                <span className="min-w-0 flex-1">{ruleText(rule)}</span>
                <span className={cx('shrink-0 font-medium', rule.does === 'accept' ? 'text-ok' : 'text-bad')}>{rule.does === 'accept' ? 'пропустить' : 'выбросить'}</span>
              </motion.li>
            ))}
          </ol>
          <p className="mt-1.5 text-[14px] text-ink-2">Не подошло ни одно правило — пакет проходит.</p>
        </section>
      </div>

      <ul className="grid gap-x-5 gap-y-2 @min-[720px]:grid-cols-3">
        {CHECKS.map(({ from, to, ask, passed, stopped }) => {
          const verdict = firstPacket(denied, from, to)
          const Mark = verdict.passed ? Check : X
          return (
            <li key={ask} className="flex gap-2 text-[15px]">
              <Mark aria-hidden className={cx('mt-0.5 size-5 shrink-0', verdict.passed ? 'text-ok' : 'text-bad')} strokeWidth={2.5} />
              <span>
                <b className="font-semibold">{ask}.</b> {verdict.passed ? passed : `${stopped}: сработало правило ${verdict.rule}.`}
              </span>
            </li>
          )
        })}
      </ul>

      <p role="status" className="min-h-[3em] max-w-[68ch] text-[16px]">{told()}</p>
    </div>
  )
}
