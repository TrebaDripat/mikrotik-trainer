import { Check, Redo2, Smartphone, Undo2 } from 'lucide-react'
import { cx } from '@/shared/cx'
import type { Picture, WbRow } from '../data/types'

const LOOK = { disabled: 'text-[#8a8a8a]', invalid: 'text-[#d00000]' } as const

/** То же самое словами: рисунок для программ чтения с экрана - одна картинка. */
function describe(picture: Picture): string {
  if (picture.kind === 'safe-mode') return 'Верхняя панель WinBox: кнопка Safe Mode нажата'
  if (picture.kind === 'url') return `Адресная строка браузера на телефоне: ${picture.text}`
  if (picture.kind === 'fields') return `${picture.title}: ${picture.fields.map(({ label, value }) => `${label} ${value === true ? 'с галочкой' : value === false ? 'без галочки' : value}`).join(', ')}`
  const row = ({ flags, cells }: WbRow) => [flags && `флаги ${flags}`, ...cells.map((cell, i) => cell && `${picture.columns[i]} ${cell}`)].filter(Boolean).join(', ')
  return `Список ${picture.title}: ${picture.rows.map(row).join('; ')}`
}

/** Значки действий, как в списках Firewall: зелёная галочка, красный крестик, подмена адреса. */
function ActionIcon({ action }: { action: string }) {
  const [path, color] = action === 'accept' ? ['M2 7l3 3 6-7', '#1a8f2e'] : action === 'drop' ? ['M3 3l7 7M10 3l-7 7', '#c81e1e'] : ['M1 5h4M1 8h4M8 2v9M11 2v9', '#3a3a3a']
  return (
    <svg viewBox="0 0 13 13" className="mr-1 inline size-3 align-[-0.12em]" fill="none" stroke={color} strokeWidth={2}>
      <path d={path} />
    </svg>
  )
}

/** Одна строка списка в две ячейки, флаги и имя: такой её и надо узнать глазами. */
export function WbSample({ row }: { row: WbRow }) {
  return (
    <span aria-hidden className={cx('inline-flex border border-ink/70 bg-white font-wb text-[12px] leading-4 font-normal whitespace-nowrap', row.look ? LOOK[row.look] : 'text-black')}>
      <span className="w-9 border-r border-[#d0d0d0] px-1.5 py-0.5">{row.flags}</span>
      <span className="min-w-24 px-1.5 py-0.5">{row.cells[0]}</span>
    </span>
  )
}

function ListBody({ columns, rows }: { columns: string[]; rows: WbRow[] }) {
  const line = 'border-r border-b border-[#d0d0d0] px-1.5 py-0.5 text-left whitespace-nowrap'
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="bg-wb-face">
          <td aria-label="флаги" className={cx(line, 'w-9')} />
          {columns.map((column) => (
            <th key={column} className={cx(line, 'font-normal')}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      {rows.map((row, index) => (
        <tbody key={index} className={row.look && LOOK[row.look]}>
          {row.comment && (
            <tr>
              <td colSpan={columns.length + 1} className="px-1.5 pt-0.5 whitespace-nowrap">
                ;;; {row.comment}
              </td>
            </tr>
          )}
          <tr className="border-b border-dotted border-[#a8a8a8] last:border-0">
            <td className="border-r border-[#d0d0d0] px-1.5 py-0.5">{row.flags}</td>
            {columns.map((column, i) => (
              <td key={column} className="border-r border-[#e4e4e4] px-1.5 py-0.5 whitespace-nowrap last:border-0">
                {column === 'Action' && <ActionIcon action={row.cells[i]!} />}
                {row.cells[i]}
              </td>
            ))}
          </tr>
        </tbody>
      ))}
    </table>
  )
}

function Fields({ fields }: { fields: { label: string; value: string | boolean }[] }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 bg-wb-face px-3 py-2.5">
      {fields.map(({ label, value }) =>
        typeof value === 'boolean' ? (
          <span key={label} className="col-start-2 flex items-center gap-1.5">
            <span className="grid size-3.5 place-items-center border border-[#7a7a7a] bg-white">{value && <Check className="size-3" strokeWidth={3} />}</span>
            {label}
          </span>
        ) : (
          <span key={label} className="contents">
            <span className="text-right">{label}:</span>
            <span className="max-w-52 border border-[#7a7a7a] bg-white px-1.5 py-0.5">{value}</span>
          </span>
        ),
      )}
    </div>
  )
}

/** Кусочек окна WinBox: что именно искать глазами. */
export function WbPicture({ picture }: { picture: Picture }) {
  if (picture.kind === 'url')
    return (
      <div role="img" aria-label={describe(picture)} className="flex max-w-sm items-center gap-2.5 rounded-full border border-line bg-sunken px-4 py-2">
        <Smartphone className="size-4 shrink-0 text-ink-2" />
        <span className="truncate font-mono text-sm">{picture.text}</span>
      </div>
    )
  const frame = 'overflow-x-auto border border-ink/70 font-wb text-[12px] leading-4 text-black'
  if (picture.kind === 'safe-mode')
    return (
      <div role="img" aria-label={describe(picture)} className={cx(frame, 'flex w-fit max-w-full items-center gap-1.5 bg-wb-face p-1.5')}>
        <Undo2 className="mx-1 size-4 text-[#2f62c9]" />
        <Redo2 className="mx-1 size-4 text-[#2f62c9]" />
        <span className="border border-[#5c5c5c] bg-[#cfcfcf] px-3 py-1 shadow-[inset_1px_1px_2px_rgb(0_0_0/0.35)]">Safe Mode</span>
      </div>
    )
  return (
    <div role="img" aria-label={describe(picture)} className={cx(frame, 'bg-white')}>
      <div className="bg-wb-title px-1.5 py-0.5 text-white">{picture.title}</div>
      {picture.kind === 'list' ? <ListBody columns={picture.columns} rows={picture.rows} /> : <Fields fields={picture.fields} />}
    </div>
  )
}
