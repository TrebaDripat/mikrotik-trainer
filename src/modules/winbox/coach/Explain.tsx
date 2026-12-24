import type { ReactNode } from 'react'
import { runtimeOf } from '@/core/router/runtime'
import { Panel } from '@/shared/ui'
import { useApp } from '@/store'
import type { WbWindow } from '@/store/winbox'
import { dialogDef, windowDef, wizardDef } from '../engine/lookup'
import type { Ctx } from '../engine/types'
import { useWbFocus } from './focus'

interface About {
  title: string
  about: string
  diffs: string[]
  winbox4?: string
}

function describe(w: WbWindow, ctx: Ctx): About {
  if (w.kind === 'window') {
    const { title, about, diff, winbox4, tabs } = windowDef(w.defId)
    const tabDiff = tabs.find((tab) => tab.id === w.tab)?.diff
    return { title: typeof title === 'string' ? title : title(ctx), about, diffs: [diff, tabDiff].filter((text) => text !== undefined), winbox4 }
  }
  if (w.kind === 'wizard') return { ...wizardDef(w.defId), diffs: [] }
  const def = dialogDef(w.defId)
  return { title: def.title(w.draft, ctx, w.itemId), about: def.about, diffs: [], winbox4: def.winbox4 }
}

const Labelled = ({ label, children }: { label: string; children: ReactNode }) => (
  <p className="text-sm text-ink-2">
    <b className="font-semibold text-ink">{label}</b> {children}
  </p>
)

function Diff({ text }: { text: string }) {
  const other = useApp((s) => (s.version === 'v7' ? 'v6' : 'v7'))
  return <Labelled label={`Отличие от ${other}.`}>{text}</Labelled>
}

/** Верхнее окно макета: на него ученик сейчас смотрит. */
export const useTopWindow = () => useApp((s) => s.windows.reduce<WbWindow | null>((best, w) => (best && best.z > w.z ? best : w), null))

/** Что это за окно: про верхнее окно макета, а если всё закрыто - приглашение. */
export function WindowInfo() {
  const config = useApp((s) => s.config)
  const version = useApp((s) => s.version)
  const top = useTopWindow()
  if (!top) {
    return (
      <Panel className="space-y-2 p-4">
        <h2 className="text-xl leading-tight font-semibold">Настрой роутер сам</h2>
        <p className="text-[15px]">Шесть квестов: от пустого роутера до гостевого Wi-Fi. Подсвечу, куда нажимать, и объясню зачем.</p>
        <p className="text-[15px]">Можно и без квеста: в макете нажимается всё, а сломать здесь нечего.</p>
        <FocusInfo />
      </Panel>
    )
  }
  const { title, about, diffs, winbox4 } = describe(top, { config, version, runtime: runtimeOf(config, version) })
  return (
    <Panel className="space-y-2 p-4">
      <h2 className="text-sm text-ink-2">
        Что это за окно <span className="block text-xl leading-tight font-semibold text-ink">{title}</span>
      </h2>
      <p className="text-[15px]">{about}</p>
      {diffs.map((diff) => (
        <Diff key={diff} text={diff} />
      ))}
      {winbox4 && <Labelled label="В WinBox 4.">{winbox4}</Labelled>}
      <FocusInfo />
    </Panel>
  )
}

/**
 * Пояснение того, на чём мышь или фокус. Высота занята заранее, чтобы колонка не прыгала от каждого движения мыши.
 * quiet - идёт квест: рассказываем только про поля открытого диалога, остальное отвлекало бы от шага.
 */
export function FocusInfo({ quiet = false }: { quiet?: boolean }) {
  const info = useWbFocus((s) => s.info)
  const editing = useApp((s) => s.windows.some((w) => w.kind !== 'window'))
  if (quiet && !editing) return null
  return (
    <div className="min-h-20 border-t border-line pt-2 text-sm text-ink-2">
      {info && (info.hint || info.diff) && (!quiet || info.kind === 'field') ? (
        <>
          <p className="font-semibold text-ink">{info.label}</p>
          {info.hint && <p>{info.hint}</p>}
          {info.diff && <Diff text={info.diff} />}
        </>
      ) : (
        <p>{quiet ? 'Непонятно поле — наведи на него мышь.' : 'Наведи мышь на пункт меню, поле или кнопку — здесь появится пояснение.'}</p>
      )}
    </div>
  )
}
