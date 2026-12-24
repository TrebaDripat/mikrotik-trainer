import { Tape } from '@/shared/ui'
import type { RosVersion } from '@/core/router/types'

const VERSIONS: RosVersion[] = ['v6', 'v7']

/** «Где это в v6 и где в v7». Колонка тренера узкая, поэтому название задачи стоит строкой над парой ячеек. */
export function CompareTable({ caption, rows, version }: { caption: string; rows: { task: string; v6: string; v7: string }[]; version: RosVersion }) {
  return (
    <table className="w-full table-fixed border-collapse text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          {VERSIONS.map((item) => (
            <th key={item} scope="col" className="pb-1 font-semibold">
              {item === version ? <Tape>RouterOS {item}</Tape> : `RouterOS ${item}`}
            </th>
          ))}
        </tr>
      </thead>
      {rows.map((row) => (
        <tbody key={row.task} className="border-b border-line last:border-0">
          <tr>
            <th scope="rowgroup" colSpan={2} className="pt-2 font-semibold">
              {row.task}
            </th>
          </tr>
          <tr>
            {VERSIONS.map((item) => (
              <td key={item} className="pr-3 pb-2 align-top text-ink-2">
                {row[item]}
              </td>
            ))}
          </tr>
        </tbody>
      ))}
    </table>
  )
}
