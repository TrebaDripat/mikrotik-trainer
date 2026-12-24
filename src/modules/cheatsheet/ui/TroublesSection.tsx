import { AppWindow, Check, RotateCcw, X } from 'lucide-react'
import type { RosVersion } from '@/core/router/types'
import { cx } from '@/shared/cx'
import { Button, Panel, Segmented, Tape } from '@/shared/ui'
import { useApp } from '@/store'
import { TROUBLES } from '../data/troubles'
import type { TroubleId, TroubleStep } from '../data/types'
import { askRouter, type CheckId } from '../logic/router-checks'
import { patchCheatsheet, useCheatsheet } from '../store'
import { openInTrainer, setTrainerVersion } from '../trainer'
import { MenuPath } from './MenuPath'
import { Rich } from './Rich'
import { WbPicture, WbSample } from './WbPicture'

const VERSIONS: { value: RosVersion; label: string }[] = [
  { value: 'v6', label: 'RouterOS v6' },
  { value: 'v7', label: 'RouterOS v7' },
]

const COLUMN_TITLES = ['Куда смотреть', 'Что должно быть видно', 'Если видишь другое'] as const
const COLUMNS = 'lg:grid lg:grid-cols-[17rem_minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-x-7'

function TroublePicker({ value }: { value: TroubleId }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <legend className="sr-only">Что случилось</legend>
      {TROUBLES.map((trouble) => (
        <label
          key={trouble.id}
          className={cx(
            'flex min-h-14 cursor-pointer items-center rounded-xl border px-4 py-2.5 text-[17px] leading-snug font-semibold transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink',
            trouble.id === value ? 'border-ink bg-ink text-white' : 'border-line bg-paper hover:border-ink-3',
          )}
        >
          <input type="radio" name="cheatsheet-trouble" className="sr-only" checked={trouble.id === value} onChange={() => patchCheatsheet({ troubleId: trouble.id })} />
          {trouble.title}
        </label>
      ))}
    </fieldset>
  )
}

/** Тот же пункт на роутере тренажёра: можно пройти список как на настоящем и свериться. */
function TrainerState({ check }: { check: CheckId }) {
  const config = useApp((s) => s.config)
  const version = useApp((s) => s.version)
  const { ok, text } = askRouter(check, config, version)
  const Icon = ok ? Check : X
  return (
    <p className="mt-3 flex items-start gap-1.5 text-sm text-ink-2">
      <Icon aria-hidden className={cx('mt-0.5 size-4 shrink-0', ok ? 'text-ok' : 'text-bad')} />
      <span>
        В тренажёре сейчас: {ok ? 'есть' : 'нет'} — <Rich text={text} />
      </span>
    </p>
  )
}

/** На широком экране подписи стоят один раз, над колонками; здесь они для узкого экрана и чтения вслух. */
const PartTitle = ({ children }: { children: string }) => <h4 className="mb-1.5 text-sm font-medium text-ink-2 lg:sr-only">{children}</h4>

function Step({ step, number, done, current, onToggle }: { step: TroubleStep; number: number; done: boolean; current: string | null; onToggle: () => void }) {
  const { open } = step
  return (
    <li className={cx('border-t border-line px-5 first:border-t-0', done ? 'py-3' : 'py-5', COLUMNS)}>
      <div className={cx(done && 'col-span-3 flex flex-wrap items-baseline gap-x-4')}>
        {current && <Tape className="mb-2">{current}</Tape>}
        <h3>
          <label className={cx('flex cursor-pointer items-start gap-3 text-[17px] leading-snug', done ? 'text-ink-2' : 'font-semibold')}>
            <input type="checkbox" checked={done} onChange={onToggle} className="mt-px size-5 shrink-0 cursor-pointer accent-ink" />
            <span>
              {number}. <Rich text={step.title} />
            </span>
          </label>
        </h3>
        <p className={cx('text-[15px]', done ? 'max-lg:pl-8' : 'mt-1.5 pl-8')}>{step.where ? <span className="text-ink-2">{step.where}</span> : <MenuPath path={step.path} className={cx(done && 'text-ink-2')} />}</p>
        {open && !done && (
          <Button size="sm" className="mt-3 ml-8 min-h-9" onClick={() => openInTrainer(open)}>
            <AppWindow aria-hidden className="size-4" />
            Открыть в тренажёре
          </Button>
        )}
      </div>
      {!done && (
        <>
          <div className="max-lg:mt-4">
            <PartTitle>{COLUMN_TITLES[1]}</PartTitle>
            <WbPicture picture={step.picture} />
            <p className="mt-2.5 text-[15px] leading-relaxed">
              <Rich text={step.text} />
            </p>
            {step.check && <TrainerState check={step.check} />}
          </div>
          <div className="max-lg:mt-4">
            <PartTitle>{COLUMN_TITLES[2]}</PartTitle>
            <dl className="space-y-3 text-[15px] leading-relaxed">
              {step.otherwise.map((symptom) => (
                <div key={symptom.see}>
                  <dt className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                    <span>
                      <Rich text={symptom.see} />
                    </span>
                    {symptom.sample && <WbSample row={symptom.sample} />}
                  </dt>
                  <dd className="text-ink-2">
                    <Rich text={symptom.text} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </>
      )}
    </li>
  )
}

/** «Диагностика глазами»: беда, упорядоченный список мест и вид правильной строки. */
export function TroublesSection() {
  const troubleId = useCheatsheet((s) => s.troubleId)
  const ticked = useCheatsheet((s) => s.ticked)
  const version = useApp((s) => s.version)
  const trouble = TROUBLES.find((item) => item.id === troubleId) ?? TROUBLES[0]!
  const steps = trouble.steps(version)
  const key = (step: TroubleStep) => `${trouble.id}/${step.id}`
  const doneCount = steps.filter((step) => ticked[key(step)]).length
  const current = steps.find((step) => !ticked[key(step)])

  return (
    <div className="space-y-4">
      <TroublePicker value={trouble.id} />
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 lg:flex-nowrap">
        <p className="max-w-[72ch] text-[17px] leading-relaxed">
          <Rich text={trouble.about} />
        </p>
        <Segmented label="Версия RouterOS" options={VERSIONS} value={version} onChange={setTrainerVersion} className="shrink-0" />
      </div>
      <Panel>
        <div aria-hidden className={cx('hidden rounded-t-xl border-b border-line px-5 py-2.5 text-sm font-medium text-ink-2', COLUMNS)}>
          {COLUMN_TITLES.map((title) => (
            <span key={title}>{title}</span>
          ))}
        </div>
        <ol>
          {steps.map((step, index) => (
            <Step
              key={step.id}
              step={step}
              number={index + 1}
              done={ticked[key(step)] === true}
              current={step === current ? (doneCount === 0 ? 'Начни отсюда' : 'Ты здесь') : null}
              onToggle={() => patchCheatsheet({ ticked: { ...ticked, [key(step)]: !ticked[key(step)] } })}
            />
          ))}
        </ol>
      </Panel>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p role="status" className="text-[15px] text-ink-2">
          Проверено {doneCount} из {steps.length}
        </p>
        {doneCount > 0 && (
          <Button look="ghost" size="sm" className="min-h-9" onClick={() => patchCheatsheet({ ticked: Object.fromEntries(Object.entries(ticked).filter(([id]) => !id.startsWith(`${trouble.id}/`))) })}>
            <RotateCcw aria-hidden className="size-4" />
            Сбросить отметки
          </Button>
        )}
      </div>
      <p className="max-w-[72ch] text-[17px] leading-relaxed">
        <Rich text={trouble.after} />
      </p>
    </div>
  )
}
