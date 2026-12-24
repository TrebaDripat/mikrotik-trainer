import { cx } from '@/shared/cx'
import { Rich } from '@/shared/ui'
import { TABLES } from '../data/tables'

/** Таблицы под рукой. Сверху ссылки: посреди беды листать некогда. */
export function TablesSection() {
  const jump = (id: string) => document.getElementById(`table-${id}`)?.scrollIntoView({ block: 'start' })
  return (
    <section aria-label="Таблицы" className="space-y-8">
      <nav aria-label="Перейти к таблице" className="flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
        {TABLES.map((table) => (
          <button key={table.id} type="button" onClick={() => jump(table.id)} className="min-h-9 font-medium underline underline-offset-4 hover:bg-tape-soft">
            {table.title}
          </button>
        ))}
      </nav>
      {TABLES.map((table) => (
        <section key={table.id} id={`table-${table.id}`} aria-labelledby={`title-${table.id}`} className="scroll-mt-4">
          <h2 id={`title-${table.id}`} className="text-2xl font-semibold">
            {table.title}
          </h2>
          {table.note && (
            <p className="mt-1 max-w-[72ch] text-[16px] text-ink-2">
              <Rich text={table.note} />
            </p>
          )}
          <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-paper">
            <table className="w-full border-collapse text-left text-[16px]">
              <thead className="bg-sunken text-[15px]">
                <tr>
                  {table.head.map((cell) => (
                    <th key={cell} scope="col" className="border-b border-line px-4 py-2 font-semibold whitespace-nowrap">
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row) => (
                  <tr key={row[0]} className="align-top not-first:border-t not-first:border-line">
                    {row.map((cell, index) => (
                      <td key={index} className={cx('px-4 py-2', table.mono?.includes(index) && 'font-mono text-[15px] whitespace-nowrap', index === 0 && 'font-semibold')}>
                        {table.mono?.includes(index) ? cell : <Rich text={cell} />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </section>
  )
}
