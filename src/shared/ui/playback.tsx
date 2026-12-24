import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, IconButton } from './Button'

export interface Playback {
  index: number
  length: number
  playing: boolean
  atStart: boolean
  atEnd: boolean
  play: () => void
  pause: () => void
  next: () => void
  prev: () => void
  restart: () => void
  goTo: (index: number) => void
}

/**
 * Проигрыватель шагов: сам листает шаги с паузой stepMs, любое ручное действие ставит его на паузу.
 * index хранит вызывающий, чтобы положение пережило смену вкладки.
 */
export function usePlayback({ length, index, onChange, stepMs = 2600, autoPlay = false }: { length: number; index: number; onChange: (index: number) => void; stepMs?: number; autoPlay?: boolean }): Playback {
  const [playing, setPlaying] = useState(autoPlay)
  const report = useRef(onChange)
  useEffect(() => {
    report.current = onChange
  })
  const last = Math.max(0, length - 1)
  const active = playing && index < last

  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => {
      report.current(index + 1)
      if (index + 1 >= last) setPlaying(false)
    }, stepMs)
    return () => clearTimeout(timer)
  }, [active, index, last, stepMs])

  const goTo = (to: number) => {
    setPlaying(false)
    onChange(Math.min(last, Math.max(0, to)))
  }
  return {
    index,
    length,
    playing: active,
    atStart: index <= 0,
    atEnd: index >= last,
    play: () => {
      if (index >= last) onChange(0)
      setPlaying(true)
    },
    pause: () => setPlaying(false),
    next: () => goTo(index + 1),
    prev: () => goTo(index - 1),
    restart: () => goTo(0),
    goTo,
  }
}

/** Кнопки проигрывателя: «Шаг назад», «Пауза» или «Пуск», «Шаг вперёд», «Сначала» и точки шагов. */
export function PlaybackControls({ playback, labels, className }: { playback: Playback; labels?: string[]; className?: string }) {
  const { index, length, playing, atStart, atEnd } = playback
  return (
    <div className={cx('flex flex-wrap items-center gap-2', className)}>
      <Button onClick={playback.prev} disabled={atStart}>
        <StepBack aria-hidden className="size-4" />
        Шаг назад
      </Button>
      <Button look="primary" onClick={playing ? playback.pause : playback.play} className="w-28">
        {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
        {playing ? 'Пауза' : 'Пуск'}
      </Button>
      <Button onClick={playback.next} disabled={atEnd}>
        Шаг вперёд
        <StepForward aria-hidden className="size-4" />
      </Button>
      <IconButton look="ghost" label="Сначала" onClick={playback.restart} disabled={atStart}>
        <RotateCcw aria-hidden className="size-4" />
      </IconButton>
      <ol className="ml-1 flex flex-wrap items-center gap-1" aria-label="Шаги">
        {Array.from({ length }, (_, step) => (
          <li key={step}>
            <button
              type="button"
              onClick={() => playback.goTo(step)}
              aria-current={step === index ? 'step' : undefined}
              aria-label={labels?.[step] ?? `Шаг ${step + 1}`}
              title={labels?.[step] ?? `Шаг ${step + 1}`}
              className={cx(
                'grid size-7 place-items-center rounded-md text-sm font-semibold tabular-nums transition-colors duration-150',
                step === index ? 'bg-tape text-ink' : step < index ? 'bg-ink/15 text-ink' : 'text-ink-3 hover:bg-ink/8',
              )}
            >
              {step + 1}
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
