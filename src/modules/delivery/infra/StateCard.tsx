import { plural } from '@/shared/plural'
import { Code, Panel } from '@/shared/ui'
import type { Thing } from './resources'

const text = (value: string | undefined) => value?.replaceAll('"', '') ?? ''
/** Главное, что записано о ресурсе. У остальных в файле тоже есть поля, но здесь они ничего не объяснят. */
const NOTE: Record<string, (thing: Thing) => string> = {
  aws_vpc: ({ attrs }) => text(attrs.cidr_block),
  aws_instance: ({ attrs }) => text(attrs.instance_type),
  aws_vpc_security_group_ingress_rule: ({ attrs }) => `порт ${attrs.from_port}`,
  aws_db_instance: ({ attrs }) => `база ${text(attrs.db_name)}, зона ${text(attrs.availability_zone).at(-1)}`,
  aws_s3_bucket: () => 'бакет',
}
const main = (thing: Thing) => thing.type in NOTE && thing.address !== 'aws_vpc_security_group_ingress_rule.db'

/** Файл состояния: связка «адрес в коде - номер в облаке», снятая при последнем apply. */
export function StateCard({ state }: { state: Thing[] }) {
  const shown = state.filter(main).sort((a, b) => a.address.localeCompare(b.address, 'en', { numeric: true }))
  const rest = state.length - shown.length
  return (
    <Panel aria-label="Файл состояния" className="p-4">
      <h3 className="text-[15px] font-semibold">Что Terraform помнит</h3>
      <p className="text-sm text-ink-2">
        Файл <Code>terraform.tfstate</Code>, записан при последнем <Code>apply</Code>. Внутри бывают и пароли, поэтому его держат в закрытом общем месте, а не в Git.
      </p>
      {shown.length === 0 ? (
        <p className="mt-2 text-[15px]">Пока пусто: Terraform ещё ничего не создал.</p>
      ) : (
        <table className="mt-2 w-full border-collapse text-left text-[14px]">
          <thead>
            <tr className="text-[13px] text-ink-2 max-[599px]:sr-only">
              <th scope="col" className="py-1 pr-3 font-medium">Адрес в коде</th>
              <th scope="col" className="py-1 pr-3 font-medium">Номер в облаке</th>
              <th scope="col" className="py-1 font-medium">Каким запомнил</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((thing) => (
              <tr key={thing.address} className="border-t border-line align-baseline max-[599px]:grid max-[599px]:py-1">
                <th scope="row" className="py-1 pr-3 font-mono text-[13px] font-medium [overflow-wrap:anywhere] max-[599px]:py-0">{thing.address}</th>
                <td className="py-1 pr-3 font-mono text-[13px] text-ink-2 [overflow-wrap:anywhere] max-[599px]:py-0">{thing.id}</td>
                <td className="py-1 max-[599px]:py-0">{NOTE[thing.type]!(thing)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rest > 0 && (
        <p className="mt-1.5 text-sm text-ink-2">
          И ещё {rest} {plural(rest, 'запись', 'записи', 'записей')}: подсети, маршрут, группы и правила.
        </p>
      )}
    </Panel>
  )
}
