import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, Server, Tag, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { DOT, LINE, placeScene, SERVER_HEIGHT, type Edge, type PlacedDot, type PlacedFlag, type Scene } from './layout'
import { nameOf } from './changes'
import type { Paint, Picture } from './view'
import type { Subject } from './Card'

const STROKE: Record<Paint, string> = { office: 'stroke-office', guest: 'stroke-guest', lan: 'stroke-lan', wan: 'stroke-wan', pale: 'stroke-steel' }
const BORDER: Record<Paint, string> = { office: 'border-office', guest: 'border-guest', lan: 'border-lan', wan: 'border-wan', pale: 'border-steel' }
const SOLID: Record<Paint, string> = { office: 'bg-office', guest: 'bg-guest', lan: 'bg-lan', wan: 'bg-wan', pale: 'bg-steel' }
const SOFT: Record<Paint, string> = { office: 'bg-office-soft text-office', guest: 'bg-guest-soft text-guest', lan: 'bg-lan-soft text-lan', wan: 'bg-wan-soft text-wan', pale: 'bg-ink/8 text-ink-2' }

const EASE = [0.22, 1, 0.36, 1] as const

/** Ширина блока: столбцы подстраиваются под неё. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(780)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const measure = () => box.clientWidth > 0 && setWidth(box.clientWidth)
    measure()
    const watcher = new ResizeObserver(measure)
    watcher.observe(box)
    return () => watcher.disconnect()
  }, [])
  return [ref, width] as const
}

function Lines({ edges, seconds }: { edges: Edge[]; seconds: number }) {
  return (
    <AnimatePresence initial={false}>
      {edges.map(({ key, d, paint }) => (
        <motion.path
          key={key}
          initial={{ opacity: 0, d }}
          animate={{ opacity: 1, d }}
          exit={{ opacity: 0 }}
          transition={{ duration: seconds, ease: EASE }}
          fill="none"
          strokeWidth={3}
          strokeDasharray={paint === 'pale' ? '3 5' : undefined}
          strokeLinecap="round"
          className={cx(STROKE[paint], 'transition-[stroke] duration-300')}
        />
      ))}
    </AnimatePresence>
  )
}

const MARK_WORD = { good: ', здесь верно', bad: ', здесь уже сломано', out: ', уже не под подозрением' }

function CommitDot({ dot, scene, seconds, onSelect }: { dot: PlacedDot; scene: Scene; seconds: number; onSelect: (subject: Subject) => void }) {
  const { commit, paint, lost, here, mark } = dot
  const joins = commit.parents.length > 1
  return (
    <motion.button
      type="button"
      onClick={() => onSelect({ kind: 'commit', id: commit.id })}
      initial={{ opacity: 0, x: dot.x, y: dot.y - 3, scale: 0.4 }}
      animate={{ opacity: 1, x: dot.x, y: dot.y - 3, scale: 1 }}
      exit={{ opacity: 0, scale: 0.4 }}
      transition={{ duration: seconds, ease: EASE }}
      style={{ width: scene.cell - 8, transformOrigin: '9px 12px' }}
      aria-label={`Коммит «${commit.message.split('\n')[0]}»${here ? ', ты здесь' : ''}${lost ? ', потерян: ни одна ветка на него не смотрит' : ''}${mark ? MARK_WORD[mark] : ''}`}
      title={`${commit.message.split('\n')[0]}, ${nameOf(commit.author)}. Щёлкни, чтобы посмотреть, что внутри`}
      className="group absolute top-0 left-0 rounded pt-[3px] text-left"
    >
      <span
        style={{ width: DOT, height: DOT }}
        className={cx(
          'grid place-items-center rounded-full transition-[background-color,border-color,opacity] duration-300',
          mark === 'good' ? 'bg-ok text-white' : mark === 'bad' ? 'bg-bad text-white' : lost ? 'border-2 border-dashed border-steel bg-paper' : joins ? cx('border-[5px] bg-paper', BORDER[paint]) : SOLID[paint],
          mark === 'out' && 'opacity-35',
          here && 'outline-[3px] outline-offset-1 outline-tape',
          'group-hover:shadow-[0_0_0_3px_rgb(23_35_43/0.18)]',
        )}
      >
        {mark === 'good' && <Check aria-hidden className="size-3" strokeWidth={4} />}
        {mark === 'bad' && <X aria-hidden className="size-3" strokeWidth={4} />}
      </span>
      {!scene.bare.has(dot.lane) && (
        // Белая подложка: линия проходит за словами, а не через них.
        <span style={{ maxHeight: scene.lines * LINE }} className={cx('mt-0.5 w-fit max-w-full overflow-hidden bg-paper text-[13px] leading-4 group-hover:underline', scene.lines > 1 ? 'line-clamp-2 [overflow-wrap:anywhere]' : 'block truncate', lost || mark === 'out' ? 'text-ink-3' : 'text-ink')}>
          {commit.message.split('\n')[0]}
        </span>
      )}
    </motion.button>
  )
}

/** Метка висит над кружком и едет вместе с веткой. */
function FlagView({ flag, seconds, busy, onSelect, onCommand }: { flag: PlacedFlag; seconds: number; busy: boolean; onSelect: (subject: Subject) => void; onCommand: (command: string) => void }) {
  const { text, kind, current, paint, roomy } = flag
  return (
    <motion.div
      initial={{ opacity: 0, x: flag.x, y: flag.y }}
      animate={{ opacity: 1, x: flag.x, y: flag.y }}
      exit={{ opacity: 0 }}
      transition={{ duration: seconds, ease: EASE }}
      style={{ width: flag.width }}
      className="absolute top-0 left-0 flex h-6 text-[13px] leading-6 whitespace-nowrap"
    >
      {kind === 'head' ? (
        <span title="HEAD показывает, на каком коммите ты стоишь" className="w-full rounded-sm bg-tape text-center font-semibold">
          <span className="font-mono">HEAD</span> ты здесь
        </span>
      ) : kind === 'tag' ? (
        <span title={`Тег ${text}: имя, которое не двигается`} className="flex w-full items-center justify-center gap-1 rounded-sm bg-ink/8 font-mono text-ink-2">
          <Tag aria-hidden className="size-3.5" />
          {text}
        </span>
      ) : kind === 'remote' ? (
        <button type="button" onClick={() => onSelect({ kind: 'remote', name: text })} title="Что ты знаешь о сервере" className="relative flex w-full items-center justify-center gap-1 rounded-sm bg-paper font-mono text-wan ring-1 ring-wan/60 transition-colors duration-150 ring-inset before:absolute before:-inset-y-1.5 before:inset-x-0 hover:bg-wan-soft">
          <Server aria-hidden className="size-3.5" />
          {text}
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onSelect({ kind: 'branch', name: text })}
            title={current ? 'Ветка, на которой ты стоишь' : `Ветка ${text}`}
            className={cx('relative min-w-0 flex-1 px-2 text-center font-mono font-semibold transition-[filter] duration-150 before:absolute before:-inset-y-1.5 before:inset-x-0 hover:brightness-90', current ? cx(SOLID[paint], 'text-white') : SOFT[paint], !current && roomy ? 'rounded-l-sm' : 'rounded-sm')}
          >
            {text}
          </button>
          {!current && roomy && (
            <button type="button" disabled={busy} onClick={() => onCommand(`git switch ${text}`)} title={`Вставить в терминал: git switch ${text}`} className={cx('relative rounded-r-sm border border-l-0 bg-paper px-2 leading-[22px] font-medium transition-colors duration-150 before:absolute before:-inset-y-1.5 before:inset-x-0 hover:bg-ink hover:text-white disabled:opacity-50', BORDER[paint])}>
              Переключиться
            </button>
          )}
        </>
      )}
    </motion.div>
  )
}

/** История: сверху то, что лежит на сервере, под ним своя копия. Одинаковые коммиты стоят друг над другом. */
export function History({ picture, busy, onSelect, onCommand }: { picture: Picture; busy: boolean; onSelect: (subject: Subject) => void; onCommand: (command: string) => void }) {
  const [box, width] = useWidth()
  const scene = useMemo(() => placeScene(picture, width), [picture, width])
  const seconds = useReducedMotion() ? 0 : 0.4
  const here = scene.dots.find((dot) => dot.here)
  const focus = here ? here.x : scene.width

  // Длинная история не помещается: показываем место, где сейчас стоят.
  useEffect(() => {
    const view = box.current
    if (!view || scene.width <= view.clientWidth) return
    if (focus < view.scrollLeft + 20 || focus > view.scrollLeft + view.clientWidth - 220) view.scrollTo?.({ left: focus - view.clientWidth + 240, behavior: seconds ? 'smooth' : 'auto' })
  }, [box, focus, scene.width, seconds])

  const top = scene.server ? SERVER_HEIGHT + 7 : 0
  return (
    // Полоса прокрутки тонкая и есть только у длинной истории; клавиатурой до коммитов доходят по кнопкам.
    <div ref={box} role="group" aria-label="История: коммиты слева направо, новые справа" className="min-w-0 overflow-x-auto overflow-y-hidden [scrollbar-width:thin]">
      <motion.div className="relative" animate={{ height: top + scene.height }} initial={false} transition={{ duration: seconds, ease: EASE }} style={{ width: scene.width }}>
        {scene.server && (
          <>
            <svg aria-hidden width={scene.width} height={SERVER_HEIGHT} className="pointer-events-none absolute top-0 left-0">
              <Lines edges={scene.server.edges} seconds={seconds} />
            </svg>
            <AnimatePresence initial={false}>
              {scene.server.dots.map((dot, index, all) => (
                <motion.div
                  key={dot.commit.id}
                  initial={{ opacity: 0, x: dot.x, scale: 0.4 }}
                  animate={{ opacity: 1, x: dot.x, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: seconds, ease: EASE }}
                  // У последнего кружка справа пусто: подпись можно не обрезать.
                  style={{ width: index === all.length - 1 ? 'max-content' : scene.cell - 8, transformOrigin: '9px 9px' }}
                  title={`${dot.commit.message.split('\n')[0]}, ${nameOf(dot.commit.author)}. ${dot.known ? 'Есть и у тебя' : 'Есть только на сервере'}`}
                  className="absolute top-[3px] left-0 text-[13px] leading-4"
                >
                  <span className="flex items-center gap-1.5">
                    <span style={{ width: DOT, height: DOT }} className="grid shrink-0 place-items-center">
                      <span className={cx('rounded-full', dot.known ? 'size-2.5 bg-wan' : 'size-4 border-[3px] border-wan bg-paper')} />
                    </span>
                    {dot.flags.map((name) => (
                      <span key={name} className="rounded-sm bg-wan px-1.5 font-mono leading-5 font-semibold text-white">
                        {name}
                      </span>
                    ))}
                  </span>
                  {!dot.known && (
                    <span className="mt-0.5 block truncate text-wan">
                      {nameOf(dot.commit.author)}: {dot.commit.message.split('\n')[0]}
                    </span>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
            <div aria-hidden style={{ top: SERVER_HEIGHT + 2 }} className="absolute inset-x-0 border-t border-line" />
          </>
        )}
        <div className="absolute left-0" style={{ top }}>
          <svg aria-hidden width={scene.width} height={scene.height} className="pointer-events-none absolute top-0 left-0">
            <Lines edges={scene.edges} seconds={seconds} />
          </svg>
          <AnimatePresence initial={false}>
            {scene.dots.map((dot) => (
              <CommitDot key={dot.commit.id} dot={dot} scene={scene} seconds={seconds} onSelect={onSelect} />
            ))}
          </AnimatePresence>
          <AnimatePresence initial={false}>
            {scene.flags.map((flag) => (
              <FlagView key={`${flag.kind}:${flag.kind === 'head' ? '' : flag.text}`} flag={flag} seconds={seconds} busy={busy} onSelect={onSelect} onCommand={onCommand} />
            ))}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  )
}
