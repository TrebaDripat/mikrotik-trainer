import { useEffect, useRef, type ReactNode } from 'react'
import { AppWindow, ArrowLeft, ArrowRight } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Panel, PlainTalk, PlaybackControls, Segmented, usePlayback, type Playback } from '@/shared/ui'
import { useApp } from '@/store'
import { holdDash } from './label'
import { Inspector } from './panels/Inspector'
import { stepsOf } from './scenarios'
import type { Scenario } from './scenarios/types'
import { Scene } from './scene/Scene'

/**
 * Стрелки листают шаги, пробел - пуск и пауза. Если до кнопки или переключателя дошли клавишей Tab,
 * эти клавиши остаются за ними; после щелчка мышью клавиши снова управляют проигрывателем.
 */
function useKeys({ playing, play, pause, next, prev }: Playback) {
  const byMouse = useRef(true)
  useEffect(() => {
    const onPointer = () => {
      byMouse.current = true
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab') byMouse.current = false
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      const target = event.target instanceof Element ? event.target : null
      const taken = (selector: string) => !byMouse.current && Boolean(target?.closest(selector))
      // Переключатель, по которому щёлкнули мышью, отпускаем: иначе на нём загорится рамка, хотя клавиши уже не его.
      if (byMouse.current && target instanceof HTMLInputElement) target.blur()
      if (event.key === 'ArrowRight' && !taken('input')) next()
      else if (event.key === 'ArrowLeft' && !taken('input')) prev()
      else if (event.key === ' ' && !taken('input, button, a')) (playing ? pause : play)()
      else return
      event.preventDefault()
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  })
}

const Key = ({ children }: { children: ReactNode }) => <kbd className="inline-grid h-6 min-w-6 place-items-center rounded border border-line bg-sunken px-1.5 font-sans text-sm text-ink-2">{children}</kbd>

/** Проигрыватель одного сценария: сцена, кнопки и пояснения к шагу. */
export function Player({ scenario }: { scenario: Scenario }) {
  const { step: index, dhcpReply } = useApp((state) => state.packets)
  const setPackets = useApp((state) => state.setPackets)
  const steps = stepsOf(scenario, dhcpReply)
  const step = steps[index]!
  // Чем длиннее пояснение, тем дольше стоит шаг: его надо успеть прочитать.
  const stepMs = 3000 + step.plain.join('').length * 24
  const playback = usePlayback({ length: steps.length, index, onChange: (to) => setPackets({ step: to }), stepMs })
  useKeys(playback)
  const { fork } = scenario

  return (
    <div className="mt-3 grid gap-4 min-[1350px]:grid-cols-[minmax(0,1fr)_340px] min-[1420px]:grid-cols-[minmax(0,1fr)_360px]">
      <Panel aria-label="Сцена" className="min-w-0 self-start">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 px-4 py-2">
          <div aria-live="polite" aria-atomic className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-[15px] text-ink-2 tabular-nums">
              Шаг {index + 1} из {steps.length}
            </span>
            <h3 className="text-xl leading-7 font-semibold">{step.title}</h3>
          </div>
          {fork && (
            <div className="flex flex-wrap items-center gap-2 text-[15px]">
              {fork.label}
              <Segmented label={fork.label} options={fork.options} value={dhcpReply} onChange={(value) => setPackets({ dhcpReply: value })} className="rounded-lg p-0.5" />
            </div>
          )}
          {fork && <p className="w-full text-sm text-ink-2">{fork.note}</p>}
        </div>
        <Scene
          scenario={scenario}
          steps={steps}
          index={index}
          className={cx('border-y border-line', fork ? 'h-[clamp(564px,calc(100dvh-var(--app-header)-228px),720px)] min-[1000px]:h-[clamp(548px,calc(100dvh-var(--app-header)-228px),720px)]' : 'h-[clamp(564px,calc(100dvh-var(--app-header)-186px),720px)] min-[1000px]:h-[clamp(548px,calc(100dvh-var(--app-header)-186px),720px)]')}
        />
        <div className="flex items-center justify-between gap-4 rounded-b-xl bg-paper px-4 py-2 min-[760px]:sticky min-[760px]:bottom-0 min-[760px]:z-10">
          <PlaybackControls playback={playback} labels={steps.map((item) => item.title)} />
          <p className="hidden shrink-0 items-center gap-1.5 text-sm text-ink-2 min-[1000px]:max-[1349px]:flex min-[1440px]:flex">
            <Key>
              <ArrowLeft aria-label="стрелка влево" className="size-3.5" />
            </Key>
            <Key>
              <ArrowRight aria-label="стрелка вправо" className="size-3.5" />
            </Key>
            шаг <Key>пробел</Key> пуск и пауза
          </p>
        </div>
      </Panel>

      <div className="grid min-w-0 content-start gap-3 min-[760px]:max-[1349px]:grid-cols-2">
        <div className="grid content-start gap-3">
          <PlainTalk className="px-4! py-3!">
            {step.plain.map((text) => (
              <p key={text}>{holdDash(text)}</p>
            ))}
          </PlainTalk>
          <Panel aria-label="Где это в WinBox" className="flex gap-2.5 px-4 py-2.5 text-[15px]">
            <AppWindow aria-hidden className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} />
            <div>
              <p>
                Где это в WinBox: <strong className="font-semibold">{step.winbox.path}</strong>
              </p>
              <p className="text-sm text-ink-2">{holdDash(step.winbox.note)}</p>
            </div>
          </Panel>
        </div>
        <Inspector steps={steps} index={index} />
      </div>
    </div>
  )
}
