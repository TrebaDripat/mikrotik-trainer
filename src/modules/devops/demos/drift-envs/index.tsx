import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Equal, EqualNot, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { plural } from '@/shared/plural'
import { BUGS, flip, onStaging, placeOf, reached, told, TRAITS, type Bug, type Place, type Same, type TraitId } from './logic'

const PLACES: { id: Place; hint: string }[] = [
  { id: 'dev', hint: 'черновик' },
  { id: 'staging', hint: 'репетиция' },
  { id: 'prod', hint: 'покупатели' },
]
const CELL = 'border-t border-line px-1 py-1 text-center'

/** Где ошибку нашли. При смене места метка переезжает в другую колонку. */
function Mark({ bug, place }: { bug: Bug; place: Place }) {
  const bad = place === 'prod'
  const Icon = bad ? X : Check
  return (
    <motion.span layoutId={`drift-envs-${bug.id}`} transition={{ duration: 0.35, ease: 'easeInOut' }} className={cx('inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-[15px] font-medium', bad ? 'bg-bad-soft text-bad' : 'bg-ok-soft text-ok')}>
      <Icon aria-hidden className="size-4 shrink-0" strokeWidth={3} />
      <span className="max-[559px]:sr-only">{bad ? 'у людей' : 'поймали'}</span>
    </motion.span>
  )
}

/** Сверху три среды и их отличия, снизу пять ошибок в тех же колонках: чем больше стейдж похож на прод, тем меньше ошибок доходит до людей. */
export default function DriftEnvs() {
  const [same, setSame] = useState<Same>([])
  const [picked, setPicked] = useState<Bug['id']>('lock')
  const bug = BUGS.find((item) => item.id === picked)!
  const left = reached(same)
  const all = same.length === TRAITS.length
  const change = (id: TraitId) => {
    setSame(flip(same, id))
    setPicked(BUGS.find((item) => item.needs === id)!.id)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="text-[15px] text-ink-2">
          <Rich text="Щёлкни значение в колонке `staging`, и оно станет как на проде." />
        </p>
        <Button size="sm" className="min-h-9" onClick={() => setSame(all ? [] : TRAITS.map(({ id }) => id))}>
          {all ? 'Вернуть как было' : 'Сделать всё как на проде'}
        </Button>
      </div>

      <div className="grid items-start gap-x-7 gap-y-4 min-[720px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <table className="w-full table-fixed border-collapse text-[15px]">
          <colgroup>
            <col className="w-[33%] sm:w-[37%]" />
            <col className="w-[17%] sm:w-[20%]" />
            <col className="w-[28%] sm:w-[22%]" />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="text-left align-bottom text-[14px] font-medium text-ink-2">
                Чем отличаются
              </th>
              {PLACES.map(({ id, hint }) => (
                <th key={id} scope="col" className="pb-1.5 font-normal">
                  <span className="block font-mono text-[15px] font-semibold">{id}</span>
                  <span className="block text-[13px] text-ink-2">{hint}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TRAITS.map((trait) => {
              const equal = same.includes(trait.id)
              const Icon = equal ? Equal : EqualNot
              return (
                <tr key={trait.id}>
                  <th scope="row" className={cx(CELL, 'pl-0 text-left font-medium max-sm:text-[14px]')}>
                    {trait.name}
                  </th>
                  <td className={cx(CELL, 'font-mono text-[14px] text-ink-2')}>{trait.dev}</td>
                  <td className={CELL}>
                    <button
                      type="button"
                      aria-pressed={equal}
                      aria-label={`${trait.name} на staging: ${onStaging(trait, same)}, ${equal ? 'как на проде' : 'не как на проде'}`}
                      onClick={() => change(trait.id)}
                      className={cx('inline-flex min-h-9 w-full max-w-36 items-center justify-center gap-1.5 rounded-lg border-2 px-1 font-mono text-[14px] font-semibold transition-colors duration-150', equal ? 'border-ok bg-ok-soft text-ok hover:border-ink' : 'border-bad bg-bad-soft text-bad hover:border-ink')}
                    >
                      <Icon aria-hidden className="size-4 shrink-0" strokeWidth={2.6} />
                      {onStaging(trait, same)}
                    </button>
                  </td>
                  <td className={cx(CELL, 'font-mono text-[14px] font-semibold')}>{trait.prod}</td>
                </tr>
              )
            })}
            <tr>
              <th scope="colgroup" colSpan={4} className="border-t-2 border-ink pt-2.5 pb-1 text-left text-[14px] font-medium text-ink-2">
                Какую ошибку где найдут
              </th>
            </tr>
            {BUGS.map((item) => {
              const place = placeOf(item, same)
              return (
                <tr key={item.id} className={cx('transition-colors duration-150', item.id === picked && 'bg-sunken')}>
                  <th scope="row" className={cx(CELL, 'p-0 text-left font-medium')}>
                    <button type="button" aria-pressed={item.id === picked} onClick={() => setPicked(item.id)} className={cx('min-h-9 w-full py-1 pr-1 pl-2 text-left leading-snug underline decoration-steel underline-offset-4 hover:decoration-ink max-sm:text-[14px]', item.id === picked && 'font-semibold decoration-ink')}>
                      {item.name}
                    </button>
                  </th>
                  {PLACES.map(({ id }) => (
                    <td key={id} className={CELL}>
                      {id === place && <Mark bug={item} place={place} />}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>

        <div role="status" className="max-w-[60ch] text-[16px]">
          <p className={cx('text-[19px] leading-snug font-semibold', left === 1 && 'text-ok')}>
            До покупателей {plural(left, 'доходит', 'доходят', 'доходят')} {left} {plural(left, 'ошибка', 'ошибки', 'ошибок')} из {BUGS.length}
          </p>
          <motion.div key={`${bug.id}-${placeOf(bug, same)}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="mt-3 border-t border-line pt-3">
            <h4 className="font-semibold">{bug.name}</h4>
            <p className="mt-1">
              <Rich text={told(bug, same)} />
            </p>
            <p className="mt-2 text-[15px] text-ink-2">Щёлкни другую ошибку, чтобы узнать, как её нашли.</p>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
