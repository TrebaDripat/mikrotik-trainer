import { FS_TEXT, type FsError } from './fs'
import type { Command, Result } from './types'

/** Что говорит сама оболочка, когда не вышло. Программы жалуются своими словами, у них они свои. */
export interface Voice {
  /** Имя скрипта и строка; у живой оболочки - «-bash». */
  who: string
  /** Это sh, а не bash: ошибки у него другими словами. */
  sh?: boolean
}
export const LIVE = '-bash'

/** Команды, которых на сервере нет, а Ubuntu знает, из какого они пакета. */
const FROM_PACKAGE: Record<string, string> = { nginx: 'nginx', docker: 'docker.io', tree: 'tree', htop: 'htop', jq: 'jq', dig: 'bind9-dnsutils', host: 'bind9-host', ansible: 'ansible-core', lsof: 'lsof', certbot: 'certbot', psql: 'postgresql-client-common', pg_dump: 'postgresql-client-common', pg_isready: 'postgresql-client-common' }

export const syntaxError = ({ who, sh }: Voice, bad: string) => (sh ? `${who}: Syntax error: ${bad === 'newline' ? 'end of file' : `"${bad}"`} unexpected\n` : `${who}: syntax error near unexpected token \`${bad}'\n`)
export const unclosed = ({ who, sh }: Voice, mark: string) => (sh ? `${who}: Syntax error: ${mark === '(' ? 'end of file unexpected (expecting ")")' : 'Unterminated quoted string'}\n` : `${who}: unexpected EOF while looking for matching \`${mark === '(' ? ')' : mark}'\n`)

/** Файл после стрелки не открылся. */
export const cannotOpen = ({ who, sh }: Voice, path: string, error: FsError, read: boolean) =>
  sh ? `${who}: cannot ${read ? 'open' : 'create'} ${path}: ${error === 'ENOENT' ? (read ? 'No such file' : 'Directory nonexistent') : FS_TEXT[error]}\n` : `${who}: ${path}: ${FS_TEXT[error]}\n`

/** Программу по этому пути запустить не вышло. */
export const cannotRun = ({ who, sh }: Voice, path: string, error: FsError): Result => ({ err: `${who}: ${path}: ${sh && error === 'ENOENT' ? 'not found' : FS_TEXT[error]}\n`, code: error === 'EACCES' || error === 'EISDIR' || error === 'ENOTDIR' ? 126 : 127 })

/** Совет поставить пакет даёт только живая оболочка: в скриптах его нет. */
export const notFound = (name: string, { who, sh }: Voice, from?: string): Result => {
  if (who !== LIVE) return { err: `${who}: ${name}: ${sh ? 'not found' : 'command not found'}\n`, code: 127 }
  const pkg = FROM_PACKAGE[name] ?? from
  return pkg ? { err: `Command '${name}' not found, but can be installed with:\nsudo apt install ${pkg}\n`, code: 127 } : { err: `${name}: command not found\n`, code: 127 }
}

/** Место кончилось, и ответ программы некуда записать. */
export const noSpace = (name: string, { who }: Voice, command: Pick<Command, 'builtin' | 'full'> | undefined) =>
  `${command?.builtin ? `${who}: ` : ''}${name}: ${command?.full ?? 'write error'}: ${FS_TEXT.ENOSPC}\n`
