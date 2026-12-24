import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, FileText, Hand, Play, RotateCcw, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, IconButton, Rich } from '@/shared/ui'
import { LINE, MODULES, nginxError, PATH, runAll, START, told, touchByHand, type Side } from './logic'

/** Дальше файл только растёт, а мысль та же. */
const ENOUGH = 5

function Column({ title, task, side }: { title: string; task: string[]; side: Side }) {
  const error = nginxError(side.file)
  const Icon = error ? X : Check
  return (
    <section aria-label={title} className="min-w-0 space-y-2.5">
      <h4 className="font-semibold">{title}</h4>
      <pre className="rounded-lg bg-ink px-3.5 py-2.5 font-mono text-[13px] leading-5 [overflow-wrap:anywhere] whitespace-pre-wrap text-white min-[720px]:min-h-25">
        {/* Хвост длинной строки уходит под неё с отступом: у левого края он читался бы как новая строка файла. */}
        {task.map((line) => (
          <span key={line} className="block pl-[6ch] -indent-[6ch]">
            {line}
          </span>
        ))}
      </pre>
      <div className="rounded-lg bg-sunken px-3.5 py-2.5 ring-1 ring-line ring-inset">
        <p className="flex items-center gap-1.5 font-mono text-[13px] text-ink-2">
          <FileText aria-hidden className="size-3.5 shrink-0" />
          {PATH}
        </p>
        <ol aria-label="Файл" className="mt-1.5 min-h-18 font-mono text-[14px] leading-6">
          {side.file.map((line, index) => (
            <motion.li key={`${index} ${line}`} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }} className="flex gap-3">
              <span aria-hidden className="text-ink-3 select-none">
                {index + 1}
              </span>
              <span className={line === LINE ? 'font-semibold' : undefined}>{line}</span>
            </motion.li>
          ))}
        </ol>
      </div>
      <p className="flex flex-wrap items-center gap-1.5 text-[15px]">
        Ответы Ansible:
        {side.answers.map((answer, index) => (
          <span key={index} className={cx('rounded-md px-1.5 py-0.5 font-mono text-[14px]', answer === 'ok' ? 'bg-ok-soft text-ok' : 'bg-guest-soft text-guest')}>
            {answer}
          </span>
        ))}
      </p>
      <p className="flex gap-2 text-[15px]">
        <Icon aria-hidden className={cx('mt-0.5 size-4.5 shrink-0', error ? 'text-bad' : 'text-ok')} strokeWidth={2.5} />
        <span>
          <span className="font-mono text-[14px]">nginx -t</span>: {error ? <span className="font-mono text-[14px] [overflow-wrap:anywhere] text-bad">{error}</span> : 'настройки в порядке'}
        </span>
      </p>
    </section>
  )
}

/** Один плейбук, две задачи: ученик запускает его снова и снова и правит файл руками. */
export default function Idempotent() {
  const [bench, setBench] = useState(START)
  const total = bench.shell.answers.length
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button look="primary" disabled={total >= ENOUGH} onClick={() => setBench(runAll(bench))}>
          <Play aria-hidden className="size-4" />
          Запустить ещё раз
        </Button>
        <Button onClick={() => setBench(touchByHand(bench))} disabled={bench.touched && bench.runs === 0}>
          <Hand aria-hidden className="size-4" />
          Поправить файл руками
        </Button>
        <IconButton look="ghost" label="Сначала" onClick={() => setBench(START)} disabled={bench === START}>
          <RotateCcw aria-hidden className="size-4" />
        </IconButton>
        <span className="text-[15px] text-ink-2">
          Запусков: <b className="font-semibold text-ink tabular-nums">{total}</b>
        </span>
      </div>
      <div className="grid gap-x-6 gap-y-5 min-[720px]:grid-cols-2">
        {MODULES.map(({ id, title, task }) => (
          <Column key={id} title={title} task={task} side={bench[id]} />
        ))}
      </div>
      <p role="status" className="min-h-[4.8em] max-w-[72ch] text-[16px] min-[720px]:min-h-[3.2em]">
        <Rich text={told(bench)} />
      </p>
    </div>
  )
}
