import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, FileCode2, Minus, Plus } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Panel } from '@/shared/ui'
import { BLOCKS, FIELD_LABEL, HEAD, linesOf, MAX_SERVERS, OPTIONS, valueOf, type BlockId, type Code, type CodeLine, type FieldId } from './code'

interface CodePanelProps {
  code: Code
  /** Пока apply строит, текст не правят. */
  locked: boolean
  onChange: (code: Code) => void
  className?: string
  children?: ReactNode
}

/** Файл main.tf: блоки включают галочкой, значения правят прямо в строке. */
export function CodePanel({ code, locked, onChange, className, children }: CodePanelProps) {
  const [open, setOpen] = useState<Partial<Record<BlockId | 'head', boolean>>>({})
  const toggle = (id: BlockId | 'head') => setOpen({ ...open, [id]: !open[id] })
  return (
    <Panel aria-label="Файл main.tf" className={cx('overflow-hidden', className)}>
      <header className="flex h-12 items-center justify-between gap-2 border-b border-line pr-2 pl-4">
        <h3 className="flex items-center gap-2 font-mono text-[15px] font-semibold">
          <FileCode2 aria-hidden className="size-4.5 text-ink-2" />
          main.tf
        </h3>
        {children}
      </header>
      <fieldset disabled={locked} className="divide-y divide-line">
        <legend className="sr-only">Что должно быть в облаке</legend>
        <div className="px-4 py-1.5">
          <Lines lines={HEAD} code={code} open={open.head ?? false} hidden="облако и регион" onToggle={() => toggle('head')} onChange={onChange} />
        </div>
        {BLOCKS.map(({ id, title, about }) => {
          const on = code.on[id]
          return (
            <section key={id} aria-label={title} className="px-4 py-1.5">
              <label className="flex min-h-9 cursor-pointer items-center gap-2.5" aria-label={title}>
                <input type="checkbox" aria-label={title} className="size-5 shrink-0 accent-ink" checked={on} onChange={() => onChange({ ...code, on: { ...code.on, [id]: !on } })} />
                <span className="leading-tight">
                  <b className={cx('text-[15px] font-semibold', !on && 'text-ink-2')}>{title}</b> <span className="text-sm text-ink-2">{about}</span>
                </span>
              </label>
              {on && <Lines lines={linesOf(id)} code={code} open={open[id] ?? false} hidden="ещё" onToggle={() => toggle(id)} onChange={onChange} />}
            </section>
          )
        })}
      </fieldset>
    </Panel>
  )
}

/** Знаки «=» стоят в столбик, как их ставит terraform fmt. Свернули блок - столбик считаем по тем строкам, что остались. */
function aligned(lines: CodeLine[]): CodeLine[] {
  const parts = lines.map((line) => /^( +)(\w+) += (.*)$/.exec(line.text))
  const width = Math.max(0, ...parts.map((part) => part?.[2]!.length ?? 0))
  return lines.map((line, index) => {
    const part = parts[index]
    return part ? { ...line, text: `${part[1]}${part[2]!.padEnd(width)} = ${part[3]}` } : line
  })
}

/** Строки блока. Служебные свёрнуты в одну, чтобы было видно то, что правят. */
function Lines({ lines, code, open, hidden, onToggle, onChange }: { lines: CodeLine[]; code: Code; open: boolean; hidden: string; onToggle: () => void; onChange: (code: Code) => void }) {
  const extra = lines.filter((line) => line.extra).length
  const Icon = open ? ChevronUp : ChevronDown
  const shown = open ? lines : aligned(lines.filter((line) => !line.extra))
  return (
    <div className="font-mono text-[13px] leading-[1.55] [font-variant-ligatures:none]">
      {shown.map((line, index) => {
        // Второе упоминание того же поля правится вместе с первым: from_port и to_port всегда равны.
        const own = line.field && shown.findIndex((other) => other.field === line.field) === index
        return (
          <div key={index} className={cx('[overflow-wrap:anywhere] whitespace-pre-wrap', own && 'flex flex-wrap items-center gap-y-0.5 py-px', line.extra && 'text-ink-2')}>
            {line.text}
            {line.field && (own ? <Field field={line.field} code={code} onChange={onChange} /> : valueOf(code, line.field))}
          </div>
        )
      })}
      {extra > 0 && (
        <button type="button" aria-expanded={open} onClick={onToggle} className="-ml-1 inline-flex min-h-9 items-center gap-1 rounded-md px-1 font-sans text-[13px] text-ink-2 hover:bg-ink/8 hover:text-ink">
          <Icon aria-hidden className="size-3.5" />
          {open ? 'свернуть' : `${hidden === 'ещё' ? 'ещё' : `${hidden}:`} ${extra} ${plural(extra, 'строка', 'строки', 'строк')}`}
        </button>
      )}
    </div>
  )
}

const BOX = 'rounded-md border border-ink-3 bg-paper font-mono text-[13px] font-semibold disabled:opacity-60'

function Field({ field, code, onChange }: { field: FieldId; code: Code; onChange: (code: Code) => void }) {
  if (field === 'count')
    return (
      <span role="group" aria-label={FIELD_LABEL.count} className={cx(BOX, 'inline-flex h-9.5 items-center')}>
        <Step label="Убрать сервер" icon={<Minus aria-hidden className="size-4" />} off={code.count <= 1} onClick={() => onChange({ ...code, count: code.count - 1 })} />
        <span aria-live="polite" className="w-6 text-center tabular-nums">
          {code.count}
        </span>
        <Step label="Добавить сервер" icon={<Plus aria-hidden className="size-4" />} off={code.count >= MAX_SERVERS} onClick={() => onChange({ ...code, count: code.count + 1 })} />
      </span>
    )
  const options = OPTIONS[field]
  const hint = options.find((option) => option.value === code[field])?.hint
  return (
    <>
      <select aria-label={FIELD_LABEL[field]} value={code[field]} onChange={(event) => onChange({ ...code, [field]: event.target.value })} className={cx(BOX, 'h-9 px-1.5')}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {valueOf({ ...code, [field]: option.value }, field)}
          </option>
        ))}
      </select>
      {hint && <span className="text-ink-2"> # {hint}</span>}
    </>
  )
}

const Step = ({ label, icon, off, onClick }: { label: string; icon: ReactNode; off: boolean; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} aria-disabled={off} onClick={off ? undefined : onClick} className={cx('grid size-9 place-items-center rounded-md hover:bg-ink/8', off && 'cursor-default opacity-30 hover:bg-transparent')}>
    {icon}
  </button>
)
