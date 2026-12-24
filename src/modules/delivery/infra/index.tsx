import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { RotateCcw, UserRound } from 'lucide-react'
import { useSessionState } from '@/shared/session'
import { Button, Panel, Rich } from '@/shared/ui'
import { Goals } from '../ui/Goals'
import { Cloud } from './Cloud'
import { CodePanel } from './CodePanel'
import { Console, Talk } from './Console'
import { changesOf, errorOf, planLines, QUESTION, type Change, type Line } from './plan'
import { StateCard } from './StateCard'
import { adopt, apply, colleague, isBuilt, serversIn, settle, start, type Bench, type Drift, type Step } from './stand'
import { ADOPTED, BACK, BROKEN, CANCELLED, doneAdvice, EDITED, GOAL_TEXT, HELLO, INIT, planAdvice, SAID, VISITED, WORKING, type Advice } from './texts'

interface Screen {
  lines: Line[]
  advice: Advice
  /** План, по которому нарисованы знаки на картинке. Текст поменяли - план устарел, знаков нет. */
  changes: Change[]
  asking: boolean
  said: Drift | null
}
const FIRST: Screen = { lines: INIT, advice: HELLO, changes: [], asking: false, said: null }

/** Идёт apply: какой шаг на экране. */
interface Work {
  steps: Step[]
  at: number
  result: Bench
  end: Line[]
}

/** «Облако из текста»: описал, посмотрел план, ответил yes - и оно стоит. */
export default function InfraStand() {
  const [bench, setBench] = useSessionState<Bench>('delivery-infra', start)
  const [screen, setScreen] = useState<Screen>(() => (bench.cloud.length > 0 ? { ...FIRST, advice: BACK } : FIRST))
  const [work, setWork] = useState<Work | null>(null)
  const calm = useReducedMotion()
  const { code, cloud, state } = bench

  // Ответ появляется под картинкой: если край экрана его прячет, прокручиваем к нему сами.
  const talk = useRef<HTMLDivElement>(null)
  const [asked, setAsked] = useState(0)
  useEffect(() => {
    if (asked > 0) talk.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
  }, [asked, calm])

  const command = (name: 'plan' | 'apply'): Line => ({ text: `$ terraform ${name}`, tone: 'in' })
  const edit = (next: Bench, advice: Advice = EDITED) => {
    setBench(next)
    setScreen({ ...screen, advice, changes: [], asking: false, said: null })
  }

  const look = (name: 'plan' | 'apply') => {
    setAsked(asked + 1)
    const error = errorOf(code)
    if (error) {
      setScreen({ ...FIRST, lines: [command(name), ...error], advice: BROKEN })
      return
    }
    const changes = changesOf(code, state, cloud)
    const lines = [command(name), ...planLines(code, state, changes)]
    if (name === 'apply' && changes.length === 0) {
      const { next, end } = apply(bench)
      setBench(next)
      setScreen({ ...FIRST, lines: [...lines, ...end], advice: bench.drift && !next.drift ? planAdvice(bench, changes, true) : doneAdvice(bench, next, changes) })
      return
    }
    const settled = settle(bench)
    if (settled !== bench) setBench(settled)
    setScreen({ lines: name === 'apply' ? [...lines, ...QUESTION] : lines, changes, advice: planAdvice(bench, changes, bench.drift !== null && settled.closed && changes.length === 0), asking: name === 'apply', said: null })
  }

  const finish = ({ steps, result, end }: Work) => {
    setWork(null)
    setBench(result)
    setScreen({ ...FIRST, lines: [...screen.lines, ...steps.flatMap((step) => step.lines), ...end], advice: doneAdvice(bench, result, screen.changes) })
  }
  const answer = (yes: boolean) => {
    const said: Line = { text: `  Enter a value: ${yes ? 'yes' : 'no'}`, tone: 'in' }
    const lines = [...screen.lines, said, { text: '' }]
    if (!yes) {
      setScreen({ ...screen, lines: [...lines, { text: 'Apply cancelled.' }], asking: false, advice: CANCELLED })
      return
    }
    const { steps, next, end } = apply(bench)
    const job: Work = { steps, at: 0, result: next, end }
    setScreen({ ...screen, lines, asking: false, advice: WORKING })
    setWork(job)
  }

  const step = work?.steps[work.at]
  const pause = calm ? 0 : step?.long ? 1100 : 170
  useEffect(() => {
    if (!work) return
    const timer = setTimeout(() => (work.at + 1 < work.steps.length ? setWork({ ...work, at: work.at + 1 }) : finish(work)), pause)
    return () => clearTimeout(timer)
    // finish читает экран на момент последнего шага, а он за время работы не меняется.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [work, pause])

  const passed = work ? work.steps.slice(0, work.at + 1) : []
  const finished = passed.flatMap((item) => item.done)
  const lines = work ? [...screen.lines, ...passed.flatMap((item) => item.lines)] : screen.lines
  const danger = screen.changes.some((change) => change.type === 'aws_db_instance' && (change.action === 'replace' || change.action === 'delete'))
  const visitors = serversIn(cloud) > 0 && !bench.drift && !work

  return (
    <div className="space-y-4">
      <Goals
        goals={[
          { id: 'infra-first', ...GOAL_TEXT.first, reached: isBuilt(cloud) },
          { id: 'infra-drift', ...GOAL_TEXT.drift, reached: bench.closed },
        ]}
      />
      <div className="grid grid-cols-1 items-start gap-4 min-[820px]:grid-cols-[minmax(0,28.75rem)_minmax(0,1fr)] min-[1320px]:grid-cols-[minmax(0,28.75rem)_minmax(0,1fr)_minmax(0,28rem)] min-[1320px]:grid-rows-[auto_1fr]">
        <CodePanel className="min-[1320px]:row-span-2" code={code} locked={work !== null} onChange={(next) => edit({ ...bench, code: next })}>
          <Button
            look="ghost"
            size="sm"
            className="min-h-9"
            disabled={work !== null}
            onClick={() => {
              setBench(start())
              setScreen(FIRST)
            }}
          >
            <RotateCcw aria-hidden className="size-4" />
            Сначала
          </Button>
        </CodePanel>

        <div className="space-y-4 min-[1320px]:contents">
          <Panel aria-label="Облако" className="p-3 pt-2">
            <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold">Облако</h3>
              <Button
                size="sm"
                className="min-h-9"
                disabled={!visitors}
                title={visitors || work ? undefined : bench.drift ? 'Коллега уже заходил: сначала закрой его правку' : 'Сначала подними хотя бы один сервер'}
                onClick={() => {
                  const next = colleague(bench)
                  setBench(next)
                  setScreen({ ...FIRST, lines: screen.lines, advice: VISITED, said: next.drift })
                  setAsked(asked + 1)
                }}
              >
                <UserRound aria-hidden className="size-4" />
                Коллега поправил руками
              </Button>
            </header>
            <Cloud cloud={step?.cloud ?? cloud} changes={screen.changes.filter((change) => !finished.includes(change.address))} orders={bench.orders} />
          </Panel>
          <div ref={talk} className="scroll-my-3 space-y-3">
            <Console lines={lines} next={screen.changes.length > 0 ? 'apply' : 'plan'} asking={screen.asking} busy={work !== null} danger={danger} onPlan={() => look('plan')} onApply={() => look('apply')} onAnswer={answer} onSkip={() => work && finish(work)} />
            <Talk advice={screen.advice} said={screen.said && SAID[screen.said]} onReturn={() => look('apply')} onAdopt={() => edit(adopt(bench), ADOPTED)} />
          </div>
        </div>

        <div className="space-y-2 min-[820px]:col-span-2 min-[1320px]:col-start-2 min-[1320px]:row-start-2">
          <StateCard state={state} />
          <p className="px-1 pt-1 text-sm">
            <Rich text="Слова отсюда: [[provider]], [[vpc]], [[security-group]], [[instance]], [[managed]], [[bucket]], [[region]], [[tfstate]], [[drift]]." />
          </p>
          <p className="max-w-[88ch] px-1 text-sm text-ink-2">
            Ответы Terraform настоящие, но сокращены: на месте пропущенных строк стоит «…», у новых ресурсов показаны только поля из кода. Номера выдуманы. Terraform даёт пустые серверы с Ubuntu, сам магазин на них ставит уже Ansible или скрипт первого запуска.
          </p>
        </div>
      </div>
    </div>
  )
}
