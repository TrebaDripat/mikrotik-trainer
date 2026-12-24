import type { ReactNode } from 'react'
import { cx } from '@/shared/cx'

/**
 * Экран стенда: слева картинка и терминал, справа задание. На узком экране задание стоит первым и прокручивается само,
 * чтобы картинка и терминал оставались на виду. picture - то, что меняется от команд, терминал занимает остаток высоты.
 */
export function BenchLayout({ panel, picture, terminal, className }: { panel: ReactNode; picture: ReactNode; terminal: ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        'grid gap-3 p-3 min-[700px]:min-h-[760px] min-[700px]:grid-rows-[auto_minmax(0,1fr)] min-[700px]:h-[calc(100dvh-var(--app-header))]',
        'min-[1100px]:min-h-[600px] min-[1100px]:grid-cols-[minmax(0,1fr)_350px] min-[1100px]:grid-rows-1 min-[1340px]:grid-cols-[minmax(0,1fr)_390px]',
        className,
      )}
    >
      <aside aria-label="Задание" className="relative min-w-0 min-[700px]:max-[1099px]:max-h-[min(348px,38dvh)] min-[700px]:overflow-y-auto min-[700px]:[scrollbar-width:thin] min-[1100px]:order-last min-[1100px]:min-h-0">
        {panel}
      </aside>
      <div className="flex min-h-0 min-w-0 flex-col gap-3">
        <div className="shrink-0">{picture}</div>
        <div className="flex min-h-[320px] flex-1 flex-col max-[699px]:h-[460px] max-[699px]:flex-none [&>*]:min-h-0 [&>*]:flex-1">{terminal}</div>
      </div>
    </div>
  )
}
