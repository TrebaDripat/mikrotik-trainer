import { visit } from '@/core/shell'
import { Panel } from '@/shared/ui'
import { useTerminal } from './bench'

/** Живая картинка сервера: по каким дверям идёт покупатель и где его остановили. */
export function ServerPicture() {
  const state = useTerminal((s) => s.state)
  const { hops } = visit(state, { path: '/api/products' })
  return (
    <Panel aria-label="Сервер" className="flex gap-4 p-3 text-[15px]">
      {hops.map((hop) => (
        <p key={hop.node}>
          {hop.node}: {hop.note}
        </p>
      ))}
    </Panel>
  )
}
