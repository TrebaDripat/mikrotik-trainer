import { randomFrom } from '@/shared/random'
import type { BlockId, Code } from './code'

/** Поля ресурса так, как их печатает Terraform: строки уже в кавычках. */
export type Attrs = Record<string, string>

export interface Resource {
  /** aws_instance.shop[0]: по этому адресу Terraform узнаёт ресурс в файле состояния. */
  address: string
  type: string
  block: BlockId
  attrs: Attrs
  /** Поля, которые станут известны только после создания: номера соседей. */
  later: string[]
}

/** То, что уже существует в облаке: у него есть номер, который выдало облако. */
export interface Thing extends Resource {
  id: string
}

const quoted = (text: string) => `"${text}"`

/** Что должно существовать, если верить тексту. */
export function resourcesOf(code: Code): Resource[] {
  const list: Resource[] = []
  const add = (block: BlockId, address: string, attrs: Attrs, later: string[] = []) => {
    if (code.on[block]) list.push({ address, type: address.split('.')[0]!, block, attrs, later })
  }
  add('net', 'aws_vpc.main', { cidr_block: quoted('10.0.0.0/24') })
  add('net', 'aws_internet_gateway.main', {}, ['vpc_id'])
  add('net', 'aws_subnet.public', { cidr_block: quoted('10.0.0.0/26'), map_public_ip_on_launch: 'true' }, ['vpc_id'])
  add('net', 'aws_subnet.db["a"]', { availability_zone: quoted('eu-central-1a'), cidr_block: quoted('10.0.0.64/26') }, ['vpc_id'])
  add('net', 'aws_subnet.db["b"]', { availability_zone: quoted('eu-central-1b'), cidr_block: quoted('10.0.0.128/26') }, ['vpc_id'])
  add('net', 'aws_route_table.public', {}, ['vpc_id'])
  add('net', 'aws_route_table_association.public', {}, ['route_table_id', 'subnet_id'])
  add('door', 'aws_security_group.web', { name: quoted('shop-web') }, ['vpc_id'])
  add('door', 'aws_vpc_security_group_ingress_rule.web', { cidr_ipv4: quoted('0.0.0.0/0'), from_port: code.port, ip_protocol: quoted('tcp'), to_port: code.port }, ['security_group_id'])
  add('door', 'aws_vpc_security_group_egress_rule.web', { cidr_ipv4: quoted('0.0.0.0/0'), ip_protocol: quoted('-1') }, ['security_group_id'])
  for (let index = 0; index < code.count; index++) add('servers', `aws_instance.shop[${index}]`, { ami: quoted('ami-0b6d9d3d33ba97d99'), instance_type: quoted(code.size), tags: `shop-${index + 1}` }, ['subnet_id'])
  add('db', 'aws_security_group.db', { name: quoted('shop-db') }, ['vpc_id'])
  add('db', 'aws_vpc_security_group_ingress_rule.db', { from_port: '5432', ip_protocol: quoted('tcp'), to_port: '5432' }, ['referenced_security_group_id', 'security_group_id'])
  add('db', 'aws_db_subnet_group.db', { name: quoted('shop-db') }, ['subnet_ids'])
  add('db', 'aws_db_instance.shop', {
    allocated_storage: '20',
    availability_zone: quoted(code.dbZone),
    db_name: quoted(code.dbName),
    engine: quoted('postgres'),
    identifier: quoted('shop-db'),
    instance_class: quoted('db.t4g.micro'),
    skip_final_snapshot: 'true',
  })
  add('bucket', 'aws_s3_bucket.media', { bucket: quoted('shop-example-media') })
  return list
}

/** Кто на кого ссылается: блоку нужны ресурсы соседа. Строка кода дословно, чтобы ошибка показала её же. */
export const NEEDS: readonly { block: BlockId; from: string; line: string; needs: BlockId; target: string }[] = [
  { block: 'door', from: 'aws_security_group.web', line: '  vpc_id = aws_vpc.main.id', needs: 'net', target: 'aws_vpc.main' },
  { block: 'servers', from: 'aws_instance.shop', line: '  subnet_id              = aws_subnet.public.id', needs: 'net', target: 'aws_subnet.public' },
  { block: 'servers', from: 'aws_instance.shop', line: '  vpc_security_group_ids = [aws_security_group.web.id]', needs: 'door', target: 'aws_security_group.web' },
  { block: 'db', from: 'aws_db_subnet_group.db', line: '  subnet_ids = [for s in aws_subnet.db : s.id]', needs: 'net', target: 'aws_subnet.db' },
  { block: 'db', from: 'aws_security_group.db', line: '  vpc_id = aws_vpc.main.id', needs: 'net', target: 'aws_vpc.main' },
  { block: 'db', from: 'aws_vpc_security_group_ingress_rule.db', line: '  referenced_security_group_id = aws_security_group.web.id', needs: 'door', target: 'aws_security_group.web' },
]

/** Поля, которые на месте не меняются: облако умеет только удалить и создать заново. */
export const FORCES_NEW: Record<string, readonly string[]> = { aws_db_instance: ['availability_zone', 'db_name'] }

/** В каком порядке строят: сначала то, на что ссылаются остальные. Порядок блоков в файле роли не играет. */
const LEVEL: Record<string, number> = {
  aws_vpc: 0, aws_s3_bucket: 0,
  aws_internet_gateway: 1, aws_subnet: 1, aws_security_group: 1,
  aws_route_table: 2, aws_vpc_security_group_ingress_rule: 2, aws_vpc_security_group_egress_rule: 2, aws_db_subnet_group: 2, aws_instance: 2,
  aws_route_table_association: 3, aws_db_instance: 3,
}
export const levelOf = (type: string) => LEVEL[type] ?? 0

const PREFIX: Record<string, string> = {
  aws_vpc: 'vpc-', aws_internet_gateway: 'igw-', aws_subnet: 'subnet-', aws_route_table: 'rtb-', aws_route_table_association: 'rtbassoc-',
  aws_security_group: 'sg-', aws_vpc_security_group_ingress_rule: 'sgr-', aws_vpc_security_group_egress_rule: 'sgr-', aws_instance: 'i-',
}

/** Номер, который выдало бы облако. Выдуманный, но по виду настоящий; у каждого созданного свой. */
export function newId(resource: Resource, born: number): string {
  if (resource.type === 'aws_s3_bucket') return resource.attrs.bucket!.replaceAll('"', '')
  if (resource.type === 'aws_db_subnet_group') return 'shop-db'
  const random = randomFrom(7919 * (born + 1))
  const letters = resource.type === 'aws_db_instance' ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567' : '0123456789abcdef'
  const size = resource.type === 'aws_db_instance' ? 26 : 16
  const tail = Array.from({ length: size }, () => letters[Math.floor(random() * letters.length)]).join('')
  return resource.type === 'aws_db_instance' ? `db-${tail}` : `${PREFIX[resource.type]}0${tail}`
}
