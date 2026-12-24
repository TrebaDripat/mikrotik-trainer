import { useMemo } from 'react'
import { Check, X } from 'lucide-react'
import { Panel } from '@/shared/ui'
import { outcomeAt, percent, simulate, type Frame, type Phase, type Plan } from './logic'
import { Strip } from './Strip'
import { BUILDS, wayLabel, WAYS } from './texts'

/** Чем кончилось. Встала - ещё не беда: беда, если при этом никому не отвечают. */
function ending(phase: Phase, frames: Frame[]): string {
  if (phase === 'returned') return 'вернулись на старую'
  if (phase === 'watch') return 'так и осталась у 5 %'
  if (phase === 'done') return 'теперь у всех'
  return frames.at(-1)!.visits.some((visit) => visit.ok) ? 'выкатка встала' : 'магазин лежит'
}
const orderOf = (plan: Plan) => BUILDS.findIndex(({ value }) => value === plan.build) * 100 + WAYS.findIndex(({ value }) => value === plan.way) * 10 + (plan.check ? 0 : 1)

/** «Что вышло»: последняя попытка по каждому способу. */
export function Results({ tried }: { tried: Plan[] }) {
  const rows = useMemo(
    () =>
      tried
        .toSorted((a, b) => orderOf(a) - orderOf(b))
        .map((plan) => {
          const frames = simulate(plan)
          return { plan, frames, ...outcomeAt(frames, plan) }
        }),
    [tried],
  )
  return (
    <Panel aria-labelledby="results-title" className="overflow-x-auto p-4">
      <h2 id="results-title" className="text-[17px] font-semibold">
        Что вышло
      </h2>
      {rows.length === 0 ? (
        <p className="mt-1 text-[15px] text-ink-2">Доведи выкатку до конца, и она появится здесь. Попробуй одну и ту же версию разными способами: сравнивать интереснее всего.</p>
      ) : (
        <table className="mt-2 w-full min-w-[760px] border-collapse text-left text-[15px]">
          <thead className="text-[14px] text-ink-2">
            <tr>
              {['Способ', 'Новая версия', 'Увидели её', 'Ошибок', 'Лишних копий', 'Откат', 'Как это выглядело'].map((title) => (
                <th key={title} scope="col" className="border-b border-line py-1.5 pr-4 font-medium last:w-[24%] last:pr-0">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ plan, frames, onNew, total, failed, extra, back, phase }, at) => (
              <tr key={`${plan.way}-${plan.build}-${plan.check}`} className={at > 0 && rows[at - 1]!.plan.build !== plan.build ? 'border-t-2 border-steel align-top' : 'border-t border-line align-top first:border-t-0'}>
                <th scope="row" className="py-2 pr-4 font-semibold">
                  {wayLabel(plan.way)}
                  {!plan.check && <span className="block text-[14px] font-normal text-ink-2">без проверки</span>}
                </th>
                <td className="py-2 pr-4">
                  {BUILDS.find(({ value }) => value === plan.build)!.label}
                  <span className="block text-[14px] text-ink-2">{ending(phase, frames)}</span>
                </td>
                <td className="py-2 pr-4 tabular-nums">{percent(onNew, total)}</td>
                <td className="py-2 pr-4 tabular-nums">
                  <span className={failed ? 'inline-flex items-center gap-1 font-semibold text-bad' : 'inline-flex items-center gap-1 font-semibold text-ok'}>
                    {failed ? <X aria-hidden className="size-4" strokeWidth={2.6} /> : <Check aria-hidden className="size-4" strokeWidth={2.6} />}
                    {failed}
                  </span>
                </td>
                <td className="py-2 pr-4 tabular-nums">{extra}</td>
                <td className="py-2 pr-4 whitespace-nowrap tabular-nums">{back === null ? '—' : `${back} с`}</td>
                <td className="py-2.5">
                  <Strip frames={frames} second={frames.length - 1} small />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}
