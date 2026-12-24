import { isoDay } from '../format'
import { SHOP } from '../shop'
import type { Machine, Result } from '../types'
import { containerById, findVolume, putVolume } from './state'
import { readInside, writeInside } from './inner'
import type { Container } from './types'

/** База внутри контейнера: где лежат её файлы, кто в неё войдёт и что ответит psql. */
export interface Base {
  user: string
  password: string
  name: string
  orders: number
}

/** Пароли и роли, таблица заказов: под такими номерами их хранит сам PostgreSQL. */
const ROLES = 'global/1260'
const ORDERS = 'base/16384/16412'
const homeOf = (c: Container) => c.env.PGDATA ?? '/var/lib/postgresql/data'

export function readBase(m: Machine, c: Container): Base | null {
  const roles = readInside(m, c, `${homeOf(c)}/${ROLES}`)
  if (!roles) return null
  const orders = /\d+/.exec(readInside(m, c, `${homeOf(c)}/${ORDERS}`) ?? '')
  return { ...(JSON.parse(roles) as Omit<Base, 'orders'>), orders: Number(orders?.[0] ?? 0) }
}

/** Записать базу туда, где лежит её папка: в том, если он есть, иначе в сам контейнер. */
export function writeBase(m: Machine, id: string, { orders, ...roles }: Base): Machine {
  const c = containerById(m, id)!
  const home = homeOf(c)
  const major = c.env.PG_MAJOR ?? '18'
  const files = { PG_VERSION: `${major}\n`, 'postgresql.conf': "listen_addresses = '*'\nport = 5432\n", [ROLES]: JSON.stringify(roles), [ORDERS]: `учебная таблица orders, строк: ${orders}\n` }
  const next = Object.entries(files).reduce((now, [name, text]) => (readInside(now, c, `${home}/${name}`) === text ? now : writeInside(now, id, `${home}/${name}`, text)), m)
  const mount = c.mounts.find((item) => item.kind === 'volume' && home.startsWith(item.to))
  const volume = mount && findVolume(next, mount.from)
  const stored = volume ? putVolume(next, { ...volume, orders }) : next
  // Своей базы на сервере нет - значит, заказы магазина живут здесь.
  return m.units['postgresql.service'] ? stored : { ...stored, orders }
}

/**
 * Дойти до базы по адресу из DATABASE_URL. Строка - последняя строка ошибки, как её пишет драйвер:
 * одинаково на сервере и в контейнере. Как найти адрес и открыта ли дверь, решает тот, кто спрашивает.
 */
export function reachBase(url: string, resolve: (host: string) => string | null, open: (ip: string, port: number) => Base | 'refused' | 'timeout' | 'closed'): Base | string {
  const parsed = /^postgres(?:ql)?:\/\/([^:]+):([^@]*)@([^:/]+)(?::(\d+))?\/(\w+)/.exec(url)
  if (!parsed) return `psycopg.ProgrammingError: missing "=" after "${url}" in connection info string`
  const [, user = '', password = '', host = '', port = '5432', name = ''] = parsed
  const ip = resolve(host)
  if (!ip) return 'psycopg.OperationalError: [Errno -2] Name or service not known'
  const base = open(ip, Number(port))
  const failed = `psycopg.OperationalError: connection failed: connection to server at "${ip}", port ${port} failed: `
  if (base === 'timeout') return 'psycopg.errors.ConnectionTimeout: connection timeout expired'
  if (base === 'refused') return `${failed}Connection refused`
  if (base === 'closed') return `${failed}server closed the connection unexpectedly`
  if (user !== base.user || password !== base.password) return `${failed}FATAL:  password authentication failed for user "${user}"`
  return name === base.name ? base : `${failed}FATAL:  database "${name}" does not exist`
}

// ---------- psql и pg_dump ----------

const row = (id: number, from: number) => `${id}\t${(id % SHOP.products.length) + 1}\t${SHOP.products[id % SHOP.products.length]!.price}\t${isoDay(from + id * 3_600_000)}`

/** Копия базы текстом: с --clean --if-exists сначала убирает старые таблицы, поэтому её можно вернуть поверх. */
export function dumpBase(orders: number, at: number, version = '18.7', clean = true): string {
  const from = at - orders * 3_600_000
  return `--
-- PostgreSQL database dump
--

-- Dumped from database version ${version}
-- Dumped by pg_dump version ${version}

SET statement_timeout = 0;
SET client_encoding = 'UTF8';
${clean ? '\nDROP TABLE IF EXISTS public.orders;\n' : ''}
CREATE TABLE public.orders (
    id bigint NOT NULL,
    product_id integer NOT NULL,
    price integer NOT NULL,
    created_at date NOT NULL
);

COPY public.orders (id, product_id, price, created_at) FROM stdin;
${Array.from({ length: orders }, (_, index) => `${row(index + 1, from)}\n`).join('')}\\.

ALTER TABLE ONLY public.orders ADD CONSTRAINT orders_pkey PRIMARY KEY (id);

--
-- PostgreSQL database dump complete
--
`
}

const table = (head: string[], rows: string[][]) => {
  const widths = head.map((name, index) => Math.max(name.length, ...rows.map((cells) => cells[index]!.length)))
  const line = (cells: string[]) => ` ${cells.map((cell, index) => (/^\d+$/.test(cell) ? cell.padStart(widths[index]!) : cell.padEnd(widths[index]!))).join(' | ')}`.trimEnd()
  const title = head.map((name, index) => `${' '.repeat(Math.floor((widths[index]! - name.length) / 2))}${name}`.padEnd(widths[index]!)).join(' | ')
  return ` ${title} \n${widths.map((width) => '-'.repeat(width + 2)).join('+')}\n${rows.map((cells) => `${line(cells)}\n`).join('')}(${rows.length} row${rows.length === 1 ? '' : 's'})\n\n`
}

/** Разбить на команды: точка с запятой, строки со слешем и блок COPY … FROM stdin до «\.». */
function statements(sql: string): string[] {
  const list: string[] = []
  let now: string[] = []
  let copying = false
  for (const line of sql.split('\n')) {
    if (copying) {
      if (line.trim() === '\\.') copying = false
      else list[list.length - 1] += `\n${line}`
      continue
    }
    if (now.length === 0 && (line.trim() === '' || line.startsWith('--'))) continue
    if (now.length === 0 && line.trim().startsWith('\\')) {
      list.push(line.trim())
      continue
    }
    for (const part of line.split(/(?<=;)/)) {
      if (part.trim() === '' && now.length === 0) continue
      now.push(part)
      if (!part.trim().endsWith(';')) continue
      list.push(now.join('\n').trim())
      now = []
      copying = /^copy\b[\s\S]*from stdin;$/i.test(list.at(-1)!)
    }
  }
  return now.join('').trim() ? [...list, now.join('\n').trim()] : list
}

/** Выполнить SQL. Умеем то, что нужно вокруг заказов; об остальном говорим честно. */
export function runSql(base: Base, sql: string, now: number): Result & { orders: number } {
  let { orders } = base
  let made = true
  let out = ''
  let err = ''
  const from = now - orders * 3_600_000
  for (const text of statements(sql)) {
    const one = text.replace(/\s+/g, ' ').replace(/;$/, '').trim()
    const lower = one.toLowerCase().replaceAll('public.', '')
    const limit = /^select \* from orders(?: order by (?:id|created_at)( desc)?)?(?: limit (\d+))?$/.exec(lower)
    if (/^copy orders\b/.test(lower)) {
      const rows = text.split('\n').slice(1).filter(Boolean).length
      if (orders > 0) err += 'ERROR:  duplicate key value violates unique constraint "orders_pkey"\nDETAIL:  Key (id)=(1) already exists.\nCONTEXT:  COPY orders, line 1\n'
      else {
        orders = rows
        out += `COPY ${rows}\n`
      }
    } else if (/^select count\(\*\)( as \w+)? from orders$/.test(lower)) out += table(['count'], [[String(orders)]])
    else if (limit) {
      const count = Math.min(orders, Number(limit[2] ?? 20))
      out += table(['id', 'product_id', 'price', 'created_at'], Array.from({ length: count }, (_, index) => row(limit[1] ? orders - index : index + 1, from).split('\t')))
      if (!limit[2] && orders > count) out += `тренажёр: показаны первые ${count} строк, всего их ${orders}\n`
    } else if (/^select \* from products/.test(lower)) out += table(['id', 'name', 'price'], SHOP.products.map((item) => [String(item.id), item.name, String(item.price)]))
    else if (/^drop table/.test(lower)) {
      made = false
      orders = 0
      out += 'DROP TABLE\n'
    } else if (/^create table/.test(lower)) {
      if (made) err += 'ERROR:  relation "orders" already exists\n'
      else out += 'CREATE TABLE\n'
      made = true
    } else if (/^(truncate( table)?|delete from) orders$/.test(lower)) {
      out += lower.startsWith('delete') ? `DELETE ${orders}\n` : 'TRUNCATE TABLE\n'
      orders = 0
    } else if (/^insert into orders/.test(lower)) {
      orders++
      out += 'INSERT 0 1\n'
    } else if (lower === '\\dt') out += `${' '.repeat(10)}List of tables\n Schema |   Name   | Type  | Owner \n--------+----------+-------+-------\n public | orders   | table | ${base.user}\n public | products | table | ${base.user}\n(2 rows)\n\n`
    else if (/^(set|alter table|create index|create sequence)\b/.test(lower)) out += `${/^(set|alter table|create index|create sequence)/.exec(lower)![1]!.toUpperCase()}\n`
    else if (lower === 'select 1') out += table(['?column?'], [['1']])
    else if (!/^\\(restrict|unrestrict|q)\b|^select pg_catalog/.test(lower)) err += `тренажёр: psql здесь понимает \\dt, SELECT count(*) FROM orders, SELECT * FROM orders LIMIT 5 и возврат копии. Не понял: ${one.slice(0, 60)}\n`
  }
  return { out, err, orders }
}
