/** Текст main.tf: какие блоки включены, что в них выбрано и как это выглядит на языке Terraform. */
export type BlockId = 'net' | 'door' | 'servers' | 'db' | 'bucket'
export type FieldId = 'count' | 'size' | 'port' | 'dbName' | 'dbZone'

export interface Code {
  on: Record<BlockId, boolean>
  count: number
  size: string
  port: string
  dbName: string
  dbZone: string
}

export const FIRST_CODE: Code = { on: { net: true, door: true, servers: true, db: false, bucket: false }, count: 1, size: 't3.micro', port: '443', dbName: 'shop', dbZone: 'eu-central-1a' }
export const MAX_SERVERS = 3

/** Из чего выбирают. count правят кнопками, остальное списком. */
export const OPTIONS: Record<Exclude<FieldId, 'count'>, { value: string; hint?: string }[]> = {
  size: [
    { value: 't3.micro', hint: '1 ГБ памяти' },
    { value: 't3.small', hint: '2 ГБ памяти' },
    { value: 't3.medium', hint: '4 ГБ памяти' },
  ],
  port: [{ value: '443', hint: 'HTTPS' }, { value: '80', hint: 'HTTP' }, { value: '8080' }, { value: '22', hint: 'SSH' }],
  dbName: [{ value: 'shop' }, { value: 'store' }, { value: 'kruzhki' }],
  dbZone: [{ value: 'eu-central-1a' }, { value: 'eu-central-1b' }],
}
export const FIELD_LABEL: Record<FieldId, string> = { count: 'Сколько серверов', size: 'Размер сервера', port: 'Открытый порт', dbName: 'Имя базы', dbZone: 'Зона базы' }

export const BLOCKS: readonly { id: BlockId; title: string; about: string }[] = [
  { id: 'net', title: 'Сеть', about: 'адреса, подсети и дорога в интернет' },
  { id: 'door', title: 'Группа безопасности', about: 'кого пускать к серверам' },
  { id: 'servers', title: 'Серверы', about: 'машины под магазин' },
  { id: 'db', title: 'База', about: 'управляемая PostgreSQL' },
  { id: 'bucket', title: 'Бакет', about: 'картинки товаров' },
]

export interface CodeLine {
  text: string
  /** Значение в конце строки правят прямо в ней, в text лежит начало до знака «=» с пробелом. */
  field?: FieldId
  /** Служебная строка: видна, когда блок развернули. */
  extra?: true
}

/** Строка, которая начинается с «· », служебная. Знак в сам файл не попадает. */
const parse = (source: string): CodeLine[] =>
  source.split('\n').map((line) => {
    const field = /<(\w+)>$/.exec(line)?.[1] as FieldId | undefined
    const text = line.replace(/^· ?/, '').replace(/<\w+>$/, '')
    return { text, ...(field && { field }), ...(line.startsWith('·') && { extra: true as const }) }
  })

export const HEAD: CodeLine[] = parse(`· terraform {
·   required_providers {
·     aws = { source = "hashicorp/aws", version = "~> 6.75" }
·   }
· }
· provider "aws" {
·   region = "eu-central-1"
· }`)

const TEXT: Record<BlockId, CodeLine[]> = {
  net: parse(`resource "aws_vpc" "main" {
  cidr_block = "10.0.0.0/24"
}
· resource "aws_internet_gateway" "main" {
·   vpc_id = aws_vpc.main.id
· }
· resource "aws_subnet" "public" {
·   vpc_id                  = aws_vpc.main.id
·   cidr_block              = "10.0.0.0/26"
·   map_public_ip_on_launch = true
· }
· resource "aws_route_table" "public" {
·   vpc_id = aws_vpc.main.id
·   route {
·     cidr_block = "0.0.0.0/0"
·     gateway_id = aws_internet_gateway.main.id
·   }
· }
· resource "aws_route_table_association" "public" {
·   subnet_id      = aws_subnet.public.id
·   route_table_id = aws_route_table.public.id
· }
· resource "aws_subnet" "db" { # базе нужны две зоны
·   for_each          = { a = "10.0.0.64/26", b = "10.0.0.128/26" }
·   vpc_id            = aws_vpc.main.id
·   cidr_block        = each.value
·   availability_zone = "eu-central-1\${each.key}"
· }`),
  door: parse(`resource "aws_vpc_security_group_ingress_rule" "web" {
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = <port>
  to_port           = <port>
·   ip_protocol       = "tcp"
·   security_group_id = aws_security_group.web.id
}
· resource "aws_security_group" "web" {
·   name   = "shop-web"
·   vpc_id = aws_vpc.main.id
· }
· resource "aws_vpc_security_group_egress_rule" "web" { # без него наружу не выйти
·   cidr_ipv4         = "0.0.0.0/0"
·   ip_protocol       = "-1"
·   security_group_id = aws_security_group.web.id
· }`),
  servers: parse(`resource "aws_instance" "shop" {
  count                  = <count>
  instance_type          = <size>
·   ami                    = data.aws_ami.ubuntu.id
·   subnet_id              = aws_subnet.public.id
·   vpc_security_group_ids = [aws_security_group.web.id]
·   tags                   = { Name = "shop-\${count.index + 1}" }
·   lifecycle { ignore_changes = [ami] } # иначе свежий образ пересоздаст сервер
}
· data "aws_ami" "ubuntu" {
·   most_recent = true
·   owners      = ["099720109477"] # Canonical
·   filter {
·     name   = "name"
·     values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
·   }
· }`),
  db: parse(`resource "aws_db_instance" "shop" {
  db_name                     = <dbName>
  availability_zone           = <dbZone>
  skip_final_snapshot         = true # без копии при удалении
·   identifier                  = "shop-db"
·   engine                      = "postgres"
·   instance_class              = "db.t4g.micro"
·   allocated_storage           = 20
·   username                    = "shop"
·   manage_master_user_password = true
·   db_subnet_group_name        = aws_db_subnet_group.db.name
·   vpc_security_group_ids      = [aws_security_group.db.id]
}
· resource "aws_db_subnet_group" "db" {
·   name       = "shop-db"
·   subnet_ids = [for s in aws_subnet.db : s.id]
· }
· resource "aws_security_group" "db" {
·   name   = "shop-db"
·   vpc_id = aws_vpc.main.id
· }
· resource "aws_vpc_security_group_ingress_rule" "db" { # в базу пускаем только серверы магазина
·   from_port                    = 5432
·   to_port                      = 5432
·   ip_protocol                  = "tcp"
·   referenced_security_group_id = aws_security_group.web.id
·   security_group_id            = aws_security_group.db.id
· }`),
  bucket: parse(`resource "aws_s3_bucket" "media" {
  bucket = "shop-example-media"
}`),
}

export const linesOf = (block: BlockId): CodeLine[] => TEXT[block]

export const valueOf = (code: Code, field: FieldId): string => (field === 'count' || field === 'port' ? String(code[field]) : `"${code[field]}"`)

/** Файл целиком, каким его читает Terraform: выключенных блоков в нём нет. */
export function fileOf(code: Code): string[] {
  const text = (lines: CodeLine[]) => lines.map((line) => line.text + (line.field ? valueOf(code, line.field) : ''))
  return [...text(HEAD), ...BLOCKS.filter((block) => code.on[block.id]).flatMap((block) => ['', ...text(TEXT[block.id])])]
}
