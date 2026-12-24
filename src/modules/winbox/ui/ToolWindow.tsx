import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { stopTool } from '../engine/actions'
import { inVersion } from '../engine/lookup'
import { advance, NEW_RUN } from '../engine/tool'
import type { Draft, ToolDef, ToolRunState } from '../engine/types'
import { useCtx } from './context'
import { Field } from './fields/Field'
import { WbButton } from './kit'
import { RowTable } from './RowTable'

const START = 'Запустить. Если инструмент уже шёл, он начнёт сначала.'
const STOP = 'Остановить. Строки останутся на экране, их можно спокойно прочитать.'

interface ToolWindowProps {
  defId: string
  tool: ToolDef
  draft: Draft
  selected: string | null
}

/** Ping, Traceroute, Torch и IP Scan: поля, кнопки, живая таблица и строка итога. */
export function ToolWindow({ defId, tool, draft, selected }: ToolWindowProps) {
  const ctx = useCtx()
  const host = `win:${defId}`
  const { running = false, run = 0 } = draft as ToolRunState
  return (
    <>
      <div className="flex shrink-0 gap-2.5 p-2 pb-1.5">
        <div className="grid min-w-0 flex-1 grid-cols-[max-content_minmax(0,1fr)] content-start gap-x-1.5 gap-y-[3px]">
          {tool.fields
            .filter((field) => inVersion(field, ctx.version))
            .map((field) => (
              <Field key={field.key} host={host} field={field} draft={draft} />
            ))}
        </div>
        <div className="flex shrink-0 flex-col gap-1">
          <WbButton target={`${host}/btn:start`} label="Start" hint={START} main={!running} />
          <WbButton target={`${host}/btn:stop`} label="Stop" hint={STOP} off={!running} />
          <WbButton target={`${host}/btn:close`} label="Close" hint="Закрыть окно инструмента." />
        </div>
      </div>
      {/* Новый запуск - новая таблица. */}
      <Results key={run} defId={defId} tool={tool} draft={draft} running={running} started={run > 0} selected={selected} />
    </>
  )
}

function Results({ defId, tool, draft, running, started, selected }: ToolWindowProps & { running: boolean; started: boolean }) {
  const ctx = useCtx()
  const [state, setState] = useState(NEW_RUN)
  const box = useRef<HTMLDivElement>(null)

  // Роутер настраивают, пока инструмент идёт: следующая строка считается уже по новым настройкам.
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setState((old) => advance(tool, old, draft, ctx)), tool.pause)
    return () => clearInterval(timer)
  }, [running, tool, draft, ctx])

  useEffect(() => {
    if (state.done) stopTool(defId)
  }, [state.done, defId])

  // Таблица едет за последней строкой, как в WinBox.
  const count = state.rows.length
  useLayoutEffect(() => {
    const view = box.current?.querySelector('table')?.parentElement
    if (view && count > 0) view.scrollTop = view.scrollHeight
  }, [count])

  const finished = started && count === 0 && (state.done || state.turn > 0)
  const empty = finished ? tool.nothing : started ? undefined : tool.empty
  return (
    <>
      <div ref={box} className="flex min-h-0 flex-1 flex-col">
        <RowTable base={`win:${defId}/results`} label="Results" columns={tool.columns.filter((column) => inVersion(column, ctx.version))} rows={state.rows} selected={selected} reorder={false} empty={empty} />
      </div>
      {/* Пока строки бегут, вслух итог не читаем: он меняется каждую секунду. */}
      <p role={running ? undefined : 'status'} aria-label="Итог" className="flex min-h-[21px] shrink-0 flex-wrap gap-x-5 px-1.5 py-[3px]">
        {tool.summary(state.rows).map((cell, index) => (
          <span key={index}>{cell}</span>
        ))}
      </p>
    </>
  )
}
