import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button } from '@/shared/ui'
import { digits, flip, has, letters, PEOPLE, RIGHTS, verdict, WHOS } from './logic'

const READY = [0o644, 0o755, 0o640, 0o600, 0o777]

/** Девять галочек прав: ученик щёлкает и сразу видит буквы, цифры, команду и кому что досталось. */
export default function ChmodSwitch() {
  const [mode, setMode] = useState(0o644)
  const code = digits(mode)
  return (
    <div className="space-y-4">
      <div className="grid gap-5 min-[720px]:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
        <div className="space-y-3">
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Кому</span>
                </th>
                {RIGHTS.map(({ id, word }) => (
                  <th key={id} scope="col" className="pb-1.5 font-medium">
                    <span className="font-mono">{id}</span> <span className="text-ink-2">{word}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {WHOS.map(({ id: who, title, hint }) => (
                <tr key={who} className="border-t border-line">
                  <th scope="row" className="py-2 pr-2 text-left font-semibold">
                    {title}
                    <span className="block text-sm font-normal text-ink-2">{hint}</span>
                  </th>
                  {RIGHTS.map(({ id: right, word }) => {
                    const on = has(mode, who, right)
                    return (
                      <td key={right} className="p-1 text-center">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={`${title}: ${word}`}
                          onClick={() => setMode(flip(mode, who, right))}
                          className={cx('h-10 w-full max-w-20 rounded-lg border-2 font-mono text-[17px] font-semibold transition-colors duration-150', on ? 'border-ink bg-ink text-white' : 'border-line bg-paper text-ink-3 hover:border-ink-3')}
                        >
                          {on ? right : '-'}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[15px] text-ink-2">Частые:</span>
            {READY.map((ready) => (
              <Button key={ready} size="sm" className="min-h-9 font-mono" aria-pressed={ready === mode} look={ready === mode ? 'primary' : 'secondary'} onClick={() => setMode(ready)}>
                {digits(ready)}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="overflow-x-auto rounded-lg bg-ink px-4 py-3 font-mono text-[14px] leading-6 whitespace-pre text-white">
            <p>
              <span className="text-steel">$</span> chmod {code} deploy.sh
            </p>
            <p>
              <span className="text-steel">$</span> ls -l deploy.sh
            </p>
            <p>
              -<motion.span key={code} initial={{ color: '#ffd21e' }} animate={{ color: '#ffffff' }} transition={{ duration: 0.8 }}>{letters(mode)}</motion.span> 1 deploy shop
            </p>
          </div>
          <ul className="space-y-1.5 text-[15px]" aria-label="Кому что можно">
            {PEOPLE.map(({ id, name, text, who }) => (
              <li key={id} className="border-t border-line pt-1.5 first:border-t-0 first:pt-0">
                <p>
                  <b className="font-mono font-semibold">{name}</b> <span className="text-ink-2">{text}</span>
                </p>
                <p className="flex flex-wrap gap-x-3">
                  {RIGHTS.map(({ id: right, word }) => {
                    const ok = has(mode, who, right)
                    const Icon = ok ? Check : X
                    return (
                      <span key={right} className={cx('inline-flex items-center gap-1', ok ? 'text-ok' : 'text-ink-3')}>
                        <Icon aria-label={ok ? 'можно' : 'нельзя'} className="size-4" strokeWidth={2.5} />
                        {word}
                      </span>
                    )
                  })}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        <b className="font-mono font-semibold">{code}.</b> {verdict(mode)}
      </p>
    </div>
  )
}
