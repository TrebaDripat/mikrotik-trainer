import { useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Check, CornerDownLeft, MapPin } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { depthOf, DIRS, dirAt, nameOf, nearby, onRoute, parentOf, promptOf, RIDDLES, ROWS, run, START, type Walk } from './logic'

const COLUMNS = 4
const leftOf = (path: string) => (depthOf(path) / COLUMNS) * 100
const topOf = (path: string) => ((dirAt(path)!.row + 0.5) / ROWS) * 100

/** Дорога от папки к вложенной: вбок, вниз и снова вбок. Начало прячется под самой папкой. */
function branch(path: string): string {
  const [x1, x2] = [leftOf(parentOf(path)) + 3, leftOf(path) + 1]
  return `M${x1} ${topOf(parentOf(path))} H${x2 - 2.5} V${topOf(path)} H${x2}`
}

/** Дерево папок. Жирная дорога от корня и есть полный путь, жёлтая метка - место, где стоят. */
function Tree({ cwd, onGo }: { cwd: string; onGo: (path: string) => void }) {
  const roads = DIRS.filter(({ path }) => path !== '/').sort((a, b) => Number(onRoute(a.path, cwd)) - Number(onRoute(b.path, cwd)))
  return (
    <div className="relative h-80">
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        {roads.map(({ path }) => (
          <path key={path} d={branch(path)} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={onRoute(path, cwd) ? 3 : 1.5} className={cx('transition-[stroke] duration-200', onRoute(path, cwd) ? 'stroke-ink' : 'stroke-steel')} />
        ))}
      </svg>
      <ul>
        {DIRS.map(({ path }) => {
          const here = path === cwd
          return (
            <li key={path} className="absolute -translate-y-1/2" style={{ left: `${leftOf(path)}%`, top: `${topOf(path)}%` }}>
              <button
                type="button"
                aria-current={here ? 'location' : undefined}
                aria-label={here ? `${path}, ты здесь` : `Перейти в ${path}`}
                onClick={() => onGo(path)}
                className={cx('relative flex min-h-9 items-center rounded-lg border px-1.5 font-mono text-[14px] font-semibold transition-colors duration-150 sm:px-2.5', here ? 'border-ink' : onRoute(path, cwd) ? 'border-ink bg-ink text-white' : 'border-line bg-paper hover:border-ink-3 hover:bg-sunken')}
              >
                {here && <motion.span layoutId="path-walk-here" transition={{ duration: 0.35, ease: 'easeInOut' }} className="absolute inset-0 rounded-[7px] bg-tape" />}
                <span className="relative flex items-center gap-1">
                  {nameOf(path)}
                  {here && <MapPin aria-hidden className="size-4 max-sm:hidden" strokeWidth={2.4} />}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Команды, которые можно не печатать. Ряды говорят, чем пути отличаются. */
function Moves({ title, lines, onRun }: { title: string; lines: string[]; onRun: (line: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-full text-[14px] text-ink-2">{title}</span>
      {lines.map((line) => (
        <Button key={line} size="sm" className="min-h-9 px-2.5 font-mono" onClick={() => onRun(line)}>
          {line}
        </Button>
      ))}
    </div>
  )
}

/** Прогулка по серверу: ходи командами или щелчком по папке и отвечай, где что лежит. */
export default function PathWalk() {
  const [walk, setWalk] = useState<Walk>(START)
  const [typed, setTyped] = useState('')
  const [riddle, setRiddle] = useState(0)
  const go = (line: string) => setWalk(run(walk, line))
  const send = (event: FormEvent) => {
    event.preventDefault()
    go(typed)
    setTyped('')
  }
  const task = RIDDLES[riddle]
  const solved = task !== undefined && walk.cwd === task.at

  return (
    <div className="space-y-3.5">
      <div role="status" className="flex min-h-[3.2em] flex-wrap items-center gap-x-4 gap-y-2 text-[16px]">
        {task === undefined ? (
          <p>Все места найдены. На другом сервере искать будешь там же: о папках в Linux договорились давно.</p>
        ) : (
          <>
            <p className="max-w-[68ch]">
              <span className="text-ink-2">
                Вопрос {riddle + 1} из {RIDDLES.length}.
              </span>{' '}
              <b className="font-semibold">
                <Rich text={task.ask} />
              </b>{' '}
              {solved ? (
                <>
                  <Check aria-hidden className="inline size-5 align-text-bottom text-ok" strokeWidth={3} />
                  <span className="font-semibold text-ok"> Здесь.</span> <Rich text={task.why} />
                </>
              ) : (
                'Дойди туда.'
              )}
            </p>
            {solved && (
              <Button size="sm" look="primary" className="min-h-9" onClick={() => setRiddle(riddle + 1)}>
                Дальше
                <ArrowRight aria-hidden className="size-4" />
              </Button>
            )}
          </>
        )}
      </div>

      <div className="grid gap-x-6 gap-y-4 min-[720px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Tree cwd={walk.cwd} onGo={(path) => go(`cd ${path}`)} />
        <div className="min-w-0 space-y-3">
          <div className="flex h-44 flex-col justify-end overflow-hidden rounded-lg bg-ink px-3.5 py-2.5 font-mono text-[13px] leading-[1.6] text-white">
            {walk.log.map(({ at, line, out }, index) => (
              <div key={`${walk.log.length}-${index}-${line}`}>
                <p className="[overflow-wrap:anywhere]">
                  <span className="text-steel">{promptOf(at)}</span> {line}
                </p>
                {out && <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{out}</p>}
              </div>
            ))}
            <form onSubmit={send} className="flex items-center gap-2">
              <label className="flex min-h-9 min-w-0 flex-1 items-center gap-2">
                <span className="shrink-0 text-steel">
                  <span className="sr-only">Команда. Ты в </span>
                  {promptOf(walk.cwd)}
                </span>
                <input value={typed} onChange={(event) => setTyped(event.target.value)} spellCheck={false} autoCapitalize="off" autoComplete="off" placeholder="cd …" className="h-9 min-w-0 flex-1 rounded bg-transparent px-1 text-white placeholder:text-ink-3" />
              </label>
              <button type="submit" aria-label="Выполнить" title="Выполнить" className="grid size-9 shrink-0 place-items-center rounded-lg text-steel hover:bg-white/12 hover:text-white">
                <CornerDownLeft aria-hidden className="size-4.5" />
              </button>
            </form>
          </div>
          <Moves title="От папки, где стоишь" lines={['ls', ...nearby(walk.cwd)]} onRun={go} />
          <Moves title="Полным путём, откуда угодно" lines={['cd ~', 'cd /etc', 'cd /var/log', 'cd /opt/shop']} onRun={go} />
        </div>
      </div>

      <p className="min-h-[3.2em] max-w-[72ch] text-[16px]">
        <b className="font-mono text-[15px] font-semibold">{walk.cwd}</b> — <Rich text={dirAt(walk.cwd)!.about.replace(/^./, (letter) => letter.toLowerCase())} />
      </p>
    </div>
  )
}
