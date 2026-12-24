import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { FileText, Info } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich } from '@/shared/ui'
import { DEMOS } from '../demos'
import type { Block, VersusSide } from '../types'
import { CardsBlock, OrderBlock, PickBlock, SortBlock } from './Exercises'

/** Ширина строки, которую удобно читать. Живые картинки шире. */
export const MEASURE = 'max-w-[68ch]'

function Side({ side }: { side: VersusSide }) {
  return (
    <div className="bg-paper p-4">
      <h4 className="font-semibold">
        <Rich text={side.title} />
      </h4>
      <ul className="mt-2 space-y-1.5 text-[16px]">
        {side.lines.map((line) => (
          <li key={line}>
            <Rich text={line} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Картинка сломалась или ещё не нарисована: урок без неё всё равно читается. */
class DemoBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <DemoMissing /> : this.props.children
  }
}
const DemoMissing = () => <p className="text-ink-2">Живая картинка не открылась. Текст урока понятен и без неё.</p>

const EmbeddedScenario = lazy(() => import('@/modules/packets/Embedded'))

function DemoBlock({ id, caption }: { id: keyof typeof DEMOS; caption: string }) {
  const Demo = DEMOS[id]
  return <Figure caption={caption}>{Demo ? <LazyDemo view={Demo} /> : <DemoMissing />}</Figure>
}
const LazyDemo = ({ view: View }: { view: ComponentType }) => <View />

function Figure({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-paper">
      <figcaption className="border-b border-line bg-sunken px-4 py-2.5 text-[15px] font-medium sm:px-5">
        <Rich text={caption} />
      </figcaption>
      <div className="p-4 sm:p-5">
        <DemoBoundary>
          <Suspense fallback={<div className="h-64" />}>{children}</Suspense>
        </DemoBoundary>
      </div>
    </figure>
  )
}

/** Файл: строки как есть, пояснения справа от своих строк, на узком экране под ними. */
function CodeFile({ title, lines, notes = [] }: Omit<Extract<Block, { kind: 'code' }>, 'kind'>) {
  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-paper">
      <figcaption className="flex items-center gap-2 border-b border-line bg-sunken px-4 py-2 font-mono text-[14px]">
        <FileText aria-hidden className="size-4 shrink-0 text-ink-2" />
        {title}
      </figcaption>
      <ol className="overflow-x-auto py-2">
        {lines.map((line, index) => {
          const note = notes.find((item) => item.line === index + 1)
          return (
            <li key={index} className={cx('grid gap-x-5 px-4', notes.length > 0 && 'min-[760px]:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]', note && 'bg-tape-soft/45 py-0.5')}>
              <span className="flex min-w-0 gap-3 font-mono text-[14px] leading-6">
                <span aria-hidden className="w-5 shrink-0 text-right text-ink-3 select-none">
                  {index + 1}
                </span>
                <span className={notes.length > 0 ? '[overflow-wrap:anywhere] whitespace-pre-wrap' : 'whitespace-pre'}>{line || ' '}</span>
              </span>
              {note && (
                <span className="text-[15px] leading-6 text-ink-2 max-[759px]:pb-1 max-[759px]:pl-8">
                  <Rich text={note.text} />
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </figure>
  )
}

function OneBlock({ block }: { block: Block }) {
  if (typeof block === 'string')
    return (
      <p className={MEASURE}>
        <Rich text={block} />
      </p>
    )
  switch (block.kind) {
    case 'list':
      return (
        <ul className={`${MEASURE} list-disc space-y-1.5 pl-5 marker:text-ink-3`}>
          {block.items.map((item) => (
            <li key={item}>
              <Rich text={item} />
            </li>
          ))}
        </ul>
      )
    case 'steps':
      return (
        <ol className={`${MEASURE} list-decimal space-y-1.5 pl-6 marker:font-semibold marker:text-ink-2`}>
          {block.items.map((item) => (
            <li key={item} className="pl-1">
              <Rich text={item} />
            </li>
          ))}
        </ol>
      )
    case 'table':
      return (
        <div className="relative overflow-x-auto rounded-xl border border-line bg-paper">
          <table className="w-full border-collapse text-left text-[16px]">
            <thead className="bg-sunken text-[15px]">
              <tr>
                {block.head.map((cell) => (
                  <th key={cell} scope="col" className="border-b border-line px-4 py-2.5 font-semibold">
                    <Rich text={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, index) => (
                <tr key={index} className="align-top not-first:border-t not-first:border-line">
                  {row.map((cell, column) => (
                    <td key={column} className="px-4 py-2.5">
                      <Rich text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'versus':
      return (
        <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
          <Side side={block.left} />
          <Side side={block.right} />
        </div>
      )
    case 'note':
      return (
        <p className={`${MEASURE} flex gap-3 rounded-lg bg-sunken px-4 py-3 text-[16px] ring-1 ring-line ring-inset`}>
          <Info aria-hidden className="mt-1 size-4.5 shrink-0 text-ink-2" />
          <span>
            <Rich text={block.text} />
          </span>
        </p>
      )
    case 'screen':
      return (
        <figure className="overflow-hidden rounded-lg bg-ink text-white">
          <figcaption className="border-b border-white/15 px-4 py-1.5 text-sm text-steel">{block.title}</figcaption>
          <pre className="overflow-x-auto px-4 py-3 font-mono text-[14px] leading-relaxed">{block.lines.join('\n')}</pre>
        </figure>
      )
    case 'code':
      return <CodeFile {...block} />
    case 'demo':
      return <DemoBlock id={block.id} caption={block.caption} />
    case 'scenario':
      return (
        <Figure caption={block.caption}>
          <EmbeddedScenario id={block.id} />
        </Figure>
      )
    case 'order':
      return <OrderBlock key={block.ask} {...block} />
    case 'sort':
      return <SortBlock key={block.ask} {...block} />
    case 'pick':
      return <PickBlock key={block.ask} {...block} />
    case 'cards':
      return <CardsBlock {...block} />
  }
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return blocks.map((block, index) => <OneBlock key={index} block={block} />)
}
