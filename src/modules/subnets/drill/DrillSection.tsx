import { useState } from 'react'
import { ArrowRight, Check, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Panel, Rich, Segmented } from '@/shared/ui'
import { makeTask, type Level, type Task } from './tasks'

const LEVELS: { value: Level; label: string }[] = [
  { value: 'easy', label: 'Маски от /24 до /30' },
  { value: 'hard', label: 'Любые маски' },
]

/** Подсказка, с которой начинают все: размер комнаты по маске. */
const SIZES = [24, 25, 26, 27, 28, 29, 30].map((prefix) => ({ prefix, size: 2 ** (32 - prefix) }))

/** Линейка от 0 до 255: комнаты и место адреса на ней. */
function Ruler({ octet, size, other }: NonNullable<Task['ruler']>) {
  const start = Math.floor(octet / size) * size
  const place = (value: number) => `${((value + 0.5) / 256) * 100}%`
  const rooms = 256 / size
  return (
    <div role="img" aria-label={`Комната от ${start} до ${start + size - 1}`} className="pt-7 pb-6">
      <div className="relative h-9 rounded-sm bg-sunken ring-1 ring-line ring-inset">
        {rooms <= 64 && Array.from({ length: rooms - 1 }, (_, i) => <span key={i} className="absolute inset-y-0 w-px bg-steel" style={{ left: `${((i + 1) / rooms) * 100}%` }} />)}
        <span className="absolute inset-y-0 bg-lan-soft ring-2 ring-lan" style={{ left: `${(start / 256) * 100}%`, width: `${(size / 256) * 100}%` }} />
        {[octet, other].map(
          (value, index) =>
            value !== undefined &&
            size < 256 && (
              <span key={index} className="absolute -top-6 -translate-x-1/2 text-center font-mono text-[14px] font-semibold" style={{ left: place(value) }}>
                .{value}
                <span className={cx('mx-auto mt-0.5 block h-8 w-0.5', index === 0 ? 'bg-ink' : 'bg-bad')} />
              </span>
            ),
        )}
        {/* Один отрезок под серединой комнаты: у маленьких комнат два числа налезли бы друг на друга. */}
        <span className="absolute top-10 -translate-x-1/2 font-mono text-[13px] whitespace-nowrap text-ink-2" style={{ left: `clamp(28px, ${((start + size / 2) / 256) * 100}%, calc(100% - 28px))` }}>
          {start}–{start + size - 1}
        </span>
      </div>
    </div>
  )
}

/** Задачи на подсети: бесконечные, с решением так, как считают в уме. */
export function DrillSection() {
  const [seed] = useState(() => Math.floor(Math.random() * 10_000))
  const [level, setLevel] = useState<Level>('easy')
  const [n, setN] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [score, setScore] = useState({ right: 0, total: 0, streak: 0 })
  const task = makeTask(seed, n, level)

  const answer = (option: number) => {
    if (chosen !== null) return
    const ok = option === task.right
    setChosen(option)
    setScore({ right: score.right + Number(ok), total: score.total + 1, streak: ok ? score.streak + 1 : 0 })
  }
  const next = (to: Level = level) => {
    setLevel(to)
    setChosen(null)
    setN(n + 1)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h2 className="text-2xl leading-tight font-semibold">Посчитай сам</h2>
          <p className="mt-1 text-[15px] text-ink-2">Такие задачи дают на собеседовании, а на работе с них начинается каждая новая сеть.</p>
        </div>
        <Segmented label="Сложность" options={LEVELS} value={level} onChange={next} />
      </div>

      <div className="grid items-start gap-4 min-[860px]:grid-cols-[minmax(0,1fr)_250px]">
        <Panel className="p-4 sm:p-6">
          <h3 className="text-xl leading-snug font-semibold">
            <Rich text={task.ask} />
          </h3>
          <ul className={cx('mt-4 grid gap-2', task.kind !== 'neighbours' && 'sm:grid-cols-2')}>
            {task.options.map((option, index) => {
              const shown = chosen !== null && (index === chosen || index === task.right)
              const ok = index === task.right
              const Icon = ok ? Check : X
              return (
                <li key={option}>
                  <button
                    type="button"
                    disabled={chosen !== null}
                    onClick={() => answer(index)}
                    className={cx(
                      'flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-4 py-2 text-left text-[17px] font-medium transition-colors duration-150 disabled:cursor-default',
                      task.kind !== 'neighbours' && 'font-mono',
                      !shown && 'border-line bg-paper enabled:hover:border-ink-3 enabled:hover:bg-sunken disabled:text-ink-3',
                      shown && (ok ? 'border-ok bg-ok-soft' : 'border-bad/50 bg-bad-soft'),
                    )}
                  >
                    {shown && <Icon aria-label={ok ? 'Верно' : 'Не то'} className={cx('size-5 shrink-0', ok ? 'text-ok' : 'text-bad')} strokeWidth={2.5} />}
                    {option}
                  </button>
                </li>
              )
            })}
          </ul>
          <div aria-live="polite" className="mt-5 min-h-24">
            {chosen !== null && (
              <>
                <h4 className="text-[17px] font-semibold">{chosen === task.right ? 'Верно. Вот как это считают' : 'Давай по шагам'}</h4>
                {task.ruler && <Ruler {...task.ruler} />}
                <ol className="mt-1 max-w-[68ch] list-decimal space-y-1 pl-6 text-[17px] marker:font-semibold marker:text-ink-2">
                  {task.solution.map((line) => (
                    <li key={line}>
                      <Rich text={line} />
                    </li>
                  ))}
                </ol>
                <Button look="primary" className="mt-4" autoFocus onClick={() => next()}>
                  Следующая
                  <ArrowRight aria-hidden className="size-4" />
                </Button>
              </>
            )}
          </div>
        </Panel>

        <aside aria-label="Помощь и счёт" className="space-y-4">
          <p role="status" className="text-[17px] tabular-nums">
            Верно: <b className="font-semibold">{score.right}</b> из {score.total}
            {score.streak > 1 && <span className="block text-[15px] text-ink-2">Подряд: {score.streak}</span>}
          </p>
          <table className="w-full border-collapse text-left text-[15px]">
            <caption className="pb-1.5 text-left font-semibold">Размер комнаты</caption>
            <thead className="text-sm text-ink-2">
              <tr className="border-b border-line">
                <th scope="col" className="py-1 font-medium">Маска</th>
                <th scope="col" className="py-1 text-right font-medium">Адресов</th>
                <th scope="col" className="py-1 text-right font-medium">Устройств</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {SIZES.map(({ prefix, size }) => (
                <tr key={prefix} className="border-b border-line">
                  <th scope="row" className="py-1 font-semibold">/{prefix}</th>
                  <td className="py-1 text-right">{size}</td>
                  <td className="py-1 text-right">{size - 2}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[15px] text-ink-2">Каждый шаг маски делит комнату пополам. Два адреса в каждой заняты: имя сети и «всем сразу».</p>
        </aside>
      </div>
    </div>
  )
}
