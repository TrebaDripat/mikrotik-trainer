import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowUp, Check, RotateCcw, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, IconButton } from '@/shared/ui'
import { move, PROBES, run, START, trace, type Mark, type Probe, type Rule } from './logic'

const MARK: Record<Mark, string> = { off: 'выключено', chain: 'другая цепочка', miss: 'не подошло', hit: 'сработало', unseen: 'не дошёл' }

function told(rules: readonly Rule[], probe: Probe): string {
  const { caught, action, good } = run(rules, probe)
  const end = action === 'accept' ? 'пропущен' : 'выброшен'
  const verdict = good ? 'Так и надо.' : probe.want === 'accept' ? 'А должен пройти.' : 'А пускать его нельзя.'
  if (caught === null) return `${probe.name}: не подошло ни одно правило, поэтому пакет ${end}. ${verdict}`
  const below = rules.slice(caught + 1).find((rule) => rule.on && rule.chain === probe.chain && rule.action === probe.want)
  const late = !good && below ? ` Правило «${below.name}» стоит ниже, до него пакет не дошёл.` : ''
  return `${probe.name}: сработало правило ${caught + 1}, пакет ${end}. ${verdict}${late}`
}

/** Список правил, который можно переставлять, и пять пакетов, которые по нему идут. */
export default function FirewallSandbox() {
  const still = useReducedMotion()
  const [rules, setRules] = useState<readonly Rule[]>(START)
  const [chosen, setChosen] = useState('admin')
  const probe = PROBES.find((item) => item.id === chosen)!
  const marks = trace(rules, probe)
  const right = PROBES.filter((item) => run(rules, item).good).length
  const toggle = (id: string) => setRules(rules.map((rule) => (rule.id === id ? { ...rule, on: !rule.on } : rule)))

  return (
    <div className="space-y-4">
      <div className="grid gap-5 min-[720px]:grid-cols-[minmax(0,1fr)_270px]">
        <section aria-label="Правила">
          <h4 className="mb-1.5 text-[15px] font-semibold">Правила, сверху вниз</h4>
          <ol className="divide-y divide-line border-y border-line">
            {rules.map((rule, index) => (
              <motion.li
                key={rule.id}
                layout={still ? false : 'position'}
                transition={{ duration: 0.2 }}
                className={cx('flex items-center gap-2 py-1.5 pr-1 transition-colors duration-150', marks[index] === 'hit' && (rule.action === 'accept' ? 'bg-ok-soft' : 'bg-bad-soft'))}
              >
                <input type="checkbox" checked={rule.on} onChange={() => toggle(rule.id)} aria-label={`Включить правило «${rule.name}»`} className="ml-2 size-4.5 shrink-0 accent-ink" />
                <span className="w-4 shrink-0 text-right text-[15px] font-semibold tabular-nums">{index + 1}</span>
                <div className={cx('min-w-0 flex-1', !rule.on && 'text-ink-3 line-through')}>
                  <p className="text-[15px] leading-snug font-medium">{rule.name}</p>
                  <p className="font-mono text-[13px] leading-snug text-ink-2">
                    {rule.chain}, {rule.when} → {rule.action}
                  </p>
                  {/* На узком экране пометке нет места сбоку. */}
                  <p className={cx('text-[13px] leading-snug sm:hidden', marks[index] === 'hit' ? 'font-semibold' : 'text-ink-3')}>{MARK[marks[index]!]}</p>
                </div>
                <span className={cx('w-19 shrink-0 max-sm:hidden text-right text-[13px] leading-tight', marks[index] === 'hit' ? 'font-semibold' : 'text-ink-3')}>{MARK[marks[index]!]}</span>
                <span className="flex shrink-0 gap-1">
                  <IconButton size="sm" look="ghost" label={`Поднять правило «${rule.name}»`} disabled={index === 0} onClick={() => setRules(move(rules, index, -1))}>
                    <ArrowUp aria-hidden className="size-4" />
                  </IconButton>
                  <IconButton size="sm" look="ghost" label={`Опустить правило «${rule.name}»`} disabled={index === rules.length - 1} onClick={() => setRules(move(rules, index, 1))}>
                    <ArrowDown aria-hidden className="size-4" />
                  </IconButton>
                </span>
              </motion.li>
            ))}
          </ol>
        </section>

        <section aria-label="Пробные пакеты">
          <h4 className="mb-1.5 text-[15px] font-semibold">Пакеты: выбери и смотри его путь</h4>
          <ul className="space-y-1.5">
            {PROBES.map((item) => {
              const { caught, action, good } = run(rules, item)
              const Icon = good ? Check : X
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={item.id === chosen}
                    onClick={() => setChosen(item.id)}
                    className={cx('flex w-full items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-150', item.id === chosen ? 'border-ink bg-sunken ring-1 ring-ink' : 'border-line hover:border-ink-3')}
                  >
                    <Icon aria-label={good ? 'Как надо' : 'Не как надо'} className={cx('mt-0.5 size-4.5 shrink-0', good ? 'text-ok' : 'text-bad')} strokeWidth={2.75} />
                    <span className="min-w-0">
                      <span className="block text-[15px] leading-snug font-medium">{item.name}</span>
                      <span className="block text-[13px] leading-snug text-ink-2">{item.path}</span>
                      <span className={cx('block text-[13px] leading-snug font-medium', good ? 'text-ok' : 'text-bad')}>
                        {action === 'accept' ? 'прошёл' : 'выброшен'}, {caught === null ? 'никто не поймал' : `правило ${caught + 1}`}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <p role="status" className="min-h-[3em] max-w-[62ch] flex-1 basis-72 text-[16px]">
          <b className="font-semibold">{right === PROBES.length ? 'Все пять как надо.' : `Как надо: ${right} из ${PROBES.length}.`}</b> {told(rules, probe)}
        </p>
        <Button look="ghost" size="sm" className="min-h-9" onClick={() => setRules(START)}>
          <RotateCcw aria-hidden className="size-4" />
          Вернуть беспорядок
        </Button>
      </div>
    </div>
  )
}
