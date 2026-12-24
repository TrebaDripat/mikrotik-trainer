import { createContext, use, useMemo, type ReactNode } from 'react'
import { runtimeOf } from '@/core/router/runtime'
import { useApp } from '@/store'
import type { Ctx } from '../engine/types'

const CtxContext = createContext<Ctx | null>(null)

/** Настройки роутера и всё, что из них следует. Считаем один раз на макет, а не в каждом списке. */
export function CtxProvider({ children }: { children: ReactNode }) {
  const config = useApp((s) => s.config)
  const version = useApp((s) => s.version)
  const ctx = useMemo<Ctx>(() => ({ config, version, runtime: runtimeOf(config, version) }), [config, version])
  return <CtxContext value={ctx}>{children}</CtxContext>
}

export function useCtx(): Ctx {
  const ctx = use(CtxContext)
  if (!ctx) throw new Error('useCtx: компонент стоит вне CtxProvider')
  return ctx
}

/** Слой поверх окон для выпадающих списков: внутри окна их обрезал бы его край. */
export const PopupLayer = createContext<HTMLElement | null>(null)
