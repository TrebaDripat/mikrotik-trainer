import { fileOf, type BlockId, type Code } from './code'
import { FORCES_NEW, NEEDS, resourcesOf, type Attrs, type Resource, type Thing } from './resources'

export type Action = 'create' | 'update' | 'replace' | 'delete'
export interface Change {
  action: Action
  address: string
  type: string
  block: BlockId
  /** Что есть сейчас и что должно стать. */
  now: Thing | null
  want: Resource | null
  /** Поля, в которых облако и код разошлись. */
  fields: string[]
}

/** Строка на экране терминала. */
export interface Line {
  text: string
  tone?: 'in' | 'add' | 'change' | 'remove' | 'strong' | 'dim' | 'bad' | 'good'
}

/** aws_instance.shop[10] после aws_instance.shop[9]: номера сравниваются как числа. */
const byAddress = (a: { address: string }, b: { address: string }) => a.address.localeCompare(b.address, 'en', { numeric: true })

/** Чем текст отличается от облака. Облако Terraform видит только по номерам из своего файла состояния. */
export function changesOf(code: Code, state: readonly Thing[], cloud: readonly Thing[]): Change[] {
  const want = resourcesOf(code)
  const known = cloud.filter((thing) => state.some((item) => item.id === thing.id))
  const changes: Change[] = []
  for (const resource of want) {
    const { address, type, block } = resource
    const now = known.find((thing) => thing.address === address) ?? null
    if (!now) changes.push({ action: 'create', address, type, block, now, want: resource, fields: [] })
    else {
      const fields = Object.keys(resource.attrs).filter((key) => resource.attrs[key] !== now.attrs[key])
      if (fields.length > 0) changes.push({ action: fields.some((key) => FORCES_NEW[type]?.includes(key)) ? 'replace' : 'update', address, type, block, now, want: resource, fields })
    }
  }
  for (const now of known) if (!want.some((resource) => resource.address === now.address)) changes.push({ action: 'delete', address: now.address, type: now.type, block: now.block, now, want: null, fields: [] })
  return changes.sort(byAddress)
}

const nameOf = (address: string) => address.split('.')[1]!.replace(/\[.*$/, '')

/** Ссылка на то, чего в файле больше нет: до облака дело не доходит. */
export function errorOf(code: Code): Line[] | null {
  const broken = NEEDS.find((need) => code.on[need.block] && !code.on[need.needs])
  if (!broken) return null
  const [type, name] = broken.from.split('.') as [string, string]
  const [missing, missingName] = broken.target.split('.') as [string, string]
  const file = fileOf(code)
  // Нужная строка внутри нужного ресурса: одинаковых vpc_id в файле несколько.
  const start = file.findIndex((line) => line.startsWith(`resource "${type}" "${name}"`))
  const row = file.indexOf(broken.line, start) + 1
  return [
    { text: 'Error: Reference to undeclared resource', tone: 'bad' },
    { text: '' },
    { text: `  on main.tf line ${row}, in resource "${type}" "${name}":` },
    { text: `  ${row}: ${broken.line}` },
    { text: '' },
    { text: `A managed resource "${missing}" "${missingName}" has not been declared in the root module.` },
  ]
}

export interface Count {
  add: number
  change: number
  destroy: number
}
/** Замена считается дважды: удалить и создать. */
export function countOf(changes: readonly Change[]): Count {
  const of = (...actions: Action[]) => changes.filter((change) => actions.includes(change.action)).length
  return { add: of('create', 'replace'), change: of('update'), destroy: of('delete', 'replace') }
}

const LEGEND: Record<Action, Line> = {
  create: { text: '  + create', tone: 'add' },
  update: { text: '  ~ update in-place', tone: 'change' },
  delete: { text: '  - destroy', tone: 'remove' },
  replace: { text: '-/+ destroy and then create replacement', tone: 'remove' },
}
const HEAD: Record<Action, string> = { create: 'will be created', update: 'will be updated in-place', delete: 'will be destroyed', replace: 'must be replaced' }
const SIGN: Record<Action, string> = { create: '  +', update: '  ~', delete: '  -', replace: '-/+' }
/** Сколько полей Terraform спрятал бы в «unchanged attributes hidden». Число примерное. */
const HIDDEN: Record<string, number> = { aws_instance: 31, aws_db_instance: 52, aws_vpc_security_group_ingress_rule: 6 }

function bodyOf({ action, type, now, want, fields }: Change): Line[] {
  const attrs: Attrs = { ...now?.attrs, ...want?.attrs }
  const whole = action === 'create' || action === 'delete'
  const keys = [...(whole ? Object.keys(attrs) : fields), ...(action === 'create' ? want!.later : []), 'id', ...(action === 'update' && attrs.tags ? ['tags'] : [])].sort()
  const width = Math.max(...keys.map((key) => key.length))
  const lines = keys.flatMap((key): Line[] => {
    const left = key.padEnd(width)
    if (key === 'tags') {
      const [mark, tone]: [string, Line['tone']] = action === 'create' ? ['+ ', 'add'] : action === 'delete' ? ['- ', 'remove'] : ['  ', undefined]
      return [
        { text: `      ${mark}${left} = {`, tone },
        { text: `          ${mark}"Name" = "${attrs.tags}"${action === 'delete' ? ' -> null' : ''}`, tone },
        { text: `        }${action === 'delete' ? ' -> null' : ''}` },
      ]
    }
    if (action === 'create') return [{ text: `      + ${left} = ${want!.attrs[key] ?? '(known after apply)'}`, tone: 'add' }]
    if (action === 'delete') return [{ text: `      - ${left} = ${key === 'id' ? `"${now!.id}"` : attrs[key]} -> null`, tone: 'remove' }]
    if (key === 'id') return action === 'replace' ? [{ text: `      ~ ${left} = "${now!.id}" -> (known after apply)`, tone: 'change' }] : [{ text: `        ${left} = "${now!.id}"` }]
    const force = FORCES_NEW[type]?.includes(key)
    return [{ text: `      ~ ${left} = ${now!.attrs[key]} -> ${want!.attrs[key]}${force ? ' # forces replacement' : ''}`, tone: force ? 'remove' : 'change' }]
  })
  return whole ? [...lines, { text: '        …', tone: 'dim' }] : [...lines, { text: `        # (${HIDDEN[type] ?? 5} unchanged attributes hidden)`, tone: 'dim' }]
}

/** Почему удаляется: номер вышел за count или блока больше нет в тексте. */
const reasonOf = (change: Change, code: Code) => {
  const index = /\[(\d+)\]$/.exec(change.address)?.[1]
  return index !== undefined && code.on[change.block] ? `  # (because index [${index}] is out of range for count)` : `  # (because ${change.address} is not in configuration)`
}

/** Terraform сначала спрашивает облако о каждом номере из своего файла. */
const refreshLines = (code: Code, state: readonly Thing[]): Line[] => {
  const lines: Line[] = code.on.servers ? [{ text: 'data.aws_ami.ubuntu: Reading...', tone: 'dim' }, { text: 'data.aws_ami.ubuntu: Read complete after 1s [id=ami-0b6d9d3d33ba97d99]', tone: 'dim' }] : []
  return [...lines, ...state.map((thing): Line => ({ text: `${thing.address}: Refreshing state... [id=${thing.id}]`, tone: 'dim' }))]
}

/** Ответ terraform plan. */
export function planLines(code: Code, state: readonly Thing[], changes: readonly Change[]): Line[] {
  const refresh = refreshLines(code, state)
  const gap: Line[] = refresh.length > 0 ? [{ text: '' }] : []
  if (changes.length === 0)
    return [
      ...refresh,
      ...gap,
      { text: 'No changes. Your infrastructure matches the configuration.', tone: 'good' },
      { text: '' },
      { text: 'Terraform has compared your real infrastructure against your configuration and found no differences, so no changes are needed.' },
    ]
  const { add, change, destroy } = countOf(changes)
  return [
    ...refresh,
    ...gap,
    { text: 'Terraform used the selected providers to generate the following execution plan. Resource actions are indicated with the following symbols:' },
    ...(['create', 'update', 'delete', 'replace'] as const).filter((action) => changes.some((item) => item.action === action)).map((action) => LEGEND[action]),
    { text: '' },
    { text: 'Terraform will perform the following actions:' },
    ...changes.flatMap((item): Line[] => [
      { text: '' },
      { text: `  # ${item.address} ${HEAD[item.action]}`, tone: 'strong' },
      ...(item.action === 'delete' ? [{ text: reasonOf(item, code) }] : []),
      { text: `${SIGN[item.action]} resource "${item.type}" "${nameOf(item.address)}" {`, tone: LEGEND[item.action].tone },
      ...bodyOf(item),
      { text: '    }' },
    ]),
    { text: '' },
    { text: `Plan: ${add} to add, ${change} to change, ${destroy} to destroy.`, tone: 'strong' },
  ]
}

export const QUESTION: Line[] = [
  { text: '' },
  { text: 'Do you want to perform these actions?', tone: 'strong' },
  { text: '  Terraform will perform the actions described above.' },
  { text: "  Only 'yes' will be accepted to approve." },
  { text: '' },
]
