import { cx } from '@/shared/cx'
import type { LabSettings } from '../logic/faults'
import { nodeTexts } from '../texts/faults'
import { NODE_ICONS } from './node-icons'

const isAddress = (value: string) => /^[0-9]/.test(value)

/** Узлы цепочки с их настройками. Сломанная настройка видна прямо на своём узле. */
export function ChainHeader({ settings }: { settings: LabSettings }) {
  return (
    <ol className="relative grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-3 lg:grid-cols-6 lg:gap-0" aria-label="Узлы на пути пакета">
      <span aria-hidden className="absolute -top-2 bottom-0 left-1/3 flex w-1/3 items-end justify-center rounded-t-xl bg-ink/6 pb-2 text-sm text-ink-2 max-lg:hidden">
        внутри одного MikroTik
      </span>
      {nodeTexts(settings).map((node) => {
        const Icon = NODE_ICONS[node.id]
        const broken = node.lines.some((line) => line.bad)
        return (
          <li key={node.id} className="relative flex flex-col items-center px-1 pb-3 text-center">
            <span className={cx('grid size-14 place-items-center rounded-full border-2', broken ? 'border-bad bg-bad-soft text-bad' : 'border-ink bg-paper')}>
              <Icon aria-hidden className="size-7" strokeWidth={1.7} />
            </span>
            <span className="mt-1 text-[15px] font-semibold">{node.name}</span>
            {node.lines.map((line) => (
              <span key={line.label ?? line.value} className={cx('rounded px-1.5 text-sm leading-6 whitespace-nowrap', line.bad ? 'bg-bad-soft font-semibold text-bad' : 'text-ink-2')}>
                {line.label && `${line.label} `}
                <span className={cx(isAddress(line.value) && 'font-mono')}>{line.value}</span>
              </span>
            ))}
          </li>
        )
      })}
    </ol>
  )
}
