import { useState } from 'react'
import { motion } from 'framer-motion'
import { FileText } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Panel, Rich, Segmented } from '@/shared/ui'
import { FILE_NAME, fileOf, type FileBlock, type System } from './files'
import { STAGES, type Line, type StageId } from './logic'

const SYSTEMS = [
  { value: 'github', label: 'GitHub Actions' },
  { value: 'gitlab', label: 'GitLab CI' },
] as const

const ROW = 'flex min-w-0 gap-3 font-mono text-[13px] leading-[1.6rem]'

/** Тот же конвейер текстом. Раскрыт кусок выбранного этапа, остальные свёрнуты до имени: видно, что файл повторяет ленту. */
export function FileView({ line, stage, system, onSystem, onStage, className }: { line: Line; stage: StageId; system: System; onSystem: (system: System) => void; onStage: (id: StageId) => void; className?: string }) {
  const [whole, setWhole] = useState(false)
  const [head, setHead] = useState(false)
  const blocks = fileOf(system, line)
  const isOpen = ({ id }: FileBlock) => (id === 'head' ? head : id === stage)
  const starts = blocks.map((_, at) => blocks.slice(0, at).reduce((sum, block) => sum + block.lines.length, 1))
  return (
    <Panel aria-label="Конвейер текстом" className={cx('overflow-hidden', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-2.5">
        <Segmented label="Чей конвейер" options={[...SYSTEMS]} value={system} onChange={onSystem} />
        <Button size="sm" className="min-h-9" aria-pressed={whole} onClick={() => setWhole(!whole)}>
          {whole ? 'Свернуть' : 'Файл целиком'}
        </Button>
      </div>
      <p className="flex items-center gap-2 bg-sunken px-4 py-2 font-mono text-[13px]">
        <FileText aria-hidden className="size-4 shrink-0 text-ink-2" />
        {FILE_NAME[system]}
      </p>
      <ol className="py-2">
        {blocks.map((block, at) => {
          const open = isOpen(block)
          const { id } = block
          const title = id === 'head' ? 'Шапка: когда запускать' : STAGES[id].name
          return (
            <motion.li key={id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className={cx(open && 'bg-tape-soft/60 py-1')}>
              {block.lines.slice(0, open || whole ? undefined : 1).map(([text, note], row) => (
                <div key={row} className={cx('grid gap-x-5 px-4', open && 'min-[760px]:max-[1279px]:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]')}>
                  {row === 0 ? (
                    <button type="button" aria-expanded={open} onClick={() => (id === 'head' ? setHead(!head) : onStage(id))} className={cx(ROW, 'items-baseline rounded-sm text-left hover:bg-ink/8')}>
                      <Number value={starts[at]!} />
                      <span className={open || whole ? '[overflow-wrap:anywhere] whitespace-pre-wrap' : 'truncate whitespace-pre'}>
                        {text}
                        {!open && !whole && ' …'}
                      </span>
                      {!open && <span className="ml-auto shrink-0 pl-3 font-sans text-[14px] text-ink-2">{title}</span>}
                    </button>
                  ) : (
                    <span className={ROW}>
                      <Number value={starts[at]! + row} />
                      {/* Длинная строка переносится под свой отступ, а сами пробелы остаются: файл можно выделить и скопировать. */}
                      <span className="[overflow-wrap:anywhere] whitespace-pre-wrap" style={{ paddingLeft: `${text.search(/\S/) + 2}ch`, textIndent: `-${text.search(/\S/) + 2}ch` }}>
                        {text}
                      </span>
                    </span>
                  )}
                  {open && (note || row === 0) && (
                    <span className="text-[15px] leading-snug text-ink-2 pb-1.5 pl-8 min-[760px]:max-[1279px]:py-0.5 min-[760px]:max-[1279px]:pl-0">
                      {row === 0 && <b className="mr-1.5 font-semibold text-ink">{title}</b>}
                      {note && <Rich text={note} />}
                    </span>
                  )}
                </div>
              ))}
            </motion.li>
          )
        })}
      </ol>
      <p className="border-t border-line px-4 py-2.5 text-[15px] text-ink-2">{line.on[stage] ? 'Щёлкни по этапу на ленте или по его имени в файле: раскроется его кусок.' : `Этап «${STAGES[stage].name}» выключен, поэтому в файле его нет.`}</p>
    </Panel>
  )
}

const Number = ({ value }: { value: number }) => (
  <span aria-hidden className="w-5 shrink-0 text-right text-ink-3 select-none">
    {value}
  </span>
)
