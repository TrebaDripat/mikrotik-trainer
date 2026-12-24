import { commands as fileCommands } from '../commands/files'
import { commands as textCommands } from '../commands/text'
import { clock, parts } from '../format'
import { find, isError, textOf } from '../fs'
import type { Ctx, Machine, Result } from '../types'
import { usersIn, withEntries } from './inner'
import { library, sitePackages } from './library'

/**
 * Команды, которым хватает самой комнаты: файлы, текст, пользователи и установка программ. Ими пользуются
 * и docker exec, и строки RUN при сборке. m в ответе - комната после команды.
 */
export interface Local extends Result {
  /** Сколько мегабайт легло на диск и сколько секунд это заняло: нужно сборке. */
  weight?: number
  seconds?: number
}
type Tool = (ctx: Ctx) => Local

export const KERNEL = '6.8.0-90-generic'

/** Библиотеки Python: версия, имя модуля, вес в мегабайтах. */
const PYPI: Record<string, [version: string, module: string, weight: number]> = {
  psycopg: ['3.2.10', 'psycopg', 8.2], 'psycopg-binary': ['3.2.10', 'psycopg_binary', 9.4], 'psycopg2-binary': ['2.9.11', 'psycopg2', 9.8], redis: ['6.4.0', 'redis', 6.1], qrcode: ['8.2', 'qrcode', 1.2], pillow: ['12.0.0', 'PIL', 14.6],
  flask: ['3.1.2', 'flask', 4.9], requests: ['2.32.5', 'requests', 3.1], fastapi: ['0.121.0', 'fastapi', 11.8], uvicorn: ['0.38.0', 'uvicorn', 2.4], gunicorn: ['23.0.0', 'gunicorn', 1.1], jinja2: ['3.1.6', 'jinja2', 1.6],
  'python-dotenv': ['1.2.1', 'dotenv', 0.3], pyyaml: ['6.0.3', 'yaml', 2.7], sqlalchemy: ['2.0.44', 'sqlalchemy', 15.2], httpx: ['0.28.1', 'httpx', 1.9], 'prometheus-client': ['0.23.1', 'prometheus_client', 0.9], numpy: ['2.3.4', 'numpy', 71], pandas: ['2.3.3', 'pandas', 158],
}
/** Пакеты Debian и Alpine, ради которых сюда обычно приходят: какие программы они кладут и сколько весят. */
const PACKAGES: Record<string, [tools: string[], weight: number]> = {
  curl: [['curl'], 9.8], wget: [['wget'], 3.6], 'iputils-ping': [['ping'], 1.4], procps: [['ps', 'top', 'free'], 5.2], nano: [['nano'], 2.9], vim: [['vim', 'vi'], 41], git: [['git'], 98], jq: [['jq'], 1.9], gcc: [['gcc'], 212], 'build-essential': [['gcc', 'make'], 308], 'postgresql-client': [['psql', 'pg_dump', 'pg_isready'], 31], 'libpq-dev': [[], 8], 'ca-certificates': [[], 0.6], tini: [['tini'], 0.1], bash: [['bash'], 2.1], 'bind-tools': [['dig'], 9],
}

/** Насколько похожи два слова: одна лишняя, пропавшая или чужая буква. */
function nearly(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let start = 0
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++
  let end = 0
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++
  return Math.max(a.length, b.length) - start - end <= 1
}

const pyVersion = (m: Machine) => m.vars.PYTHON_VERSION ?? '3.14.4'

function pipInstall(m: Machine, args: string[], cwd: string): Local {
  const wanted: { line: string; from: string }[] = []
  let target = sitePackages(pyVersion(m))
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!
    if (word === '-r' || word === '--requirement') {
      const path = args[++at] ?? ''
      const file = find(m, path.startsWith('/') ? path : `${cwd}/${path}`, 'root')
      if (isError(file)) return { err: `ERROR: Could not open requirements file: [Errno 2] No such file or directory: '${path}'\n`, code: 1, seconds: 0.6 }
      textOf(m, file.path).split('\n').forEach((line, index) => wanted.push({ line: line.replace(/#.*$/, '').trim(), from: ` (from -r ${path} (line ${index + 1}))` }))
    } else if (/^--(target|prefix)=/.test(word)) target = word.startsWith('--target') ? word.slice(9) : `${word.slice(9)}/lib/python${pyVersion(m).split('.').slice(0, 2).join('.')}/site-packages`
    else if (word === '--target' || word === '--prefix') target = args[++at] ?? target
    else if (!word.startsWith('-')) wanted.push({ line: word, from: '' })
  }
  if (m.user !== 'root') return { err: "Defaulting to user installation because normal site-packages is not writeable\nERROR: Could not install packages due to an OSError: [Errno 13] Permission denied: '/.local'\nCheck the permissions.\n", code: 1, seconds: 1.1 }
  let out = ''
  let weight = 0
  let files: Record<string, string> = {}
  const done: string[] = []
  for (const { line, from } of wanted.filter((item) => item.line)) {
    const [, name = '', , given] = /^([A-Za-z0-9][\w.-]*)(\[[^\]]*\])?\s*(?:[=~<>!]=?=?\s*([\w.]+))?/.exec(line) ?? []
    const key = name.toLowerCase().replaceAll('_', '-')
    const known = PYPI[key]
    // Почти настоящее имя - это опечатка. Остальному верим: библиотек в мире сотни тысяч.
    if (!name || (!known && Object.keys(PYPI).some((item) => nearly(item, key)))) return { out, err: `ERROR: Could not find a version that satisfies the requirement ${line} (from versions: none)\nERROR: No matching distribution found for ${line}\n`, code: 1, seconds: 2.4 }
    const [latest, module, size] = known ?? ['1.0.0', key.replaceAll('-', '_'), 3]
    const version = given ?? latest
    out += `Collecting ${line}${from}\n  Downloading ${key.replaceAll('-', '_')}-${version}-py3-none-any.whl\n`
    files = { ...files, ...library(target, key, version, module) }
    weight += size
    done.push(`${key}-${version}`)
  }
  return { m: withEntries(m, files), out: `${out}Successfully installed ${done.join(' ')}\n`, weight: 7.9 + weight, seconds: 3.1 + done.length * 1.4 }
}

function pip(ctx: Ctx): Local {
  const { m, args } = ctx
  const site = sitePackages(pyVersion(m))
  const installed = Object.keys(m.disk).flatMap((path) => (path.startsWith(`${site}/`) && path.endsWith('.dist-info') ? [/([^/]+)-([^-/]+)\.dist-info$/.exec(path)!.slice(1, 3) as [string, string]] : [])).sort()
  if (args[0] === 'install') return pipInstall(m, args.slice(1), m.cwd)
  if (args[0] === 'freeze') return { out: installed.filter(([name]) => name !== 'pip').map(([name, version]) => `${name}==${version}\n`).join('') }
  if (args[0] === 'list') {
    const width = Math.max(7, ...installed.map(([name]) => name.length))
    return { out: `${'Package'.padEnd(width)} Version\n${'-'.repeat(width)} -------\n${installed.map(([name, version]) => `${name.padEnd(width)} ${version}\n`).join('')}` }
  }
  if (args[0] === '--version') return { out: `pip 25.3 from ${site}/pip (python ${pyVersion(m).split('.').slice(0, 2).join('.')})\n` }
  return { err: 'тренажёр: pip здесь умеет install, list и freeze\n', code: 1 }
}

/** apt-get и apk: без списка пакетов (update) Debian не найдёт ничего, в образах его специально не оставляют. */
function packages(ctx: Ctx): Local {
  const { m, args, name } = ctx
  const alpine = name === 'apk'
  const [verb = '', ...rest] = args.filter((word) => !word.startsWith('-'))
  const lists = '/var/lib/apt/lists/deb.debian.org'
  if (m.user !== 'root') return alpine ? { err: 'ERROR: Unable to lock database: Permission denied\nERROR: Failed to open apk database: Permission denied\n', code: 99 } : { err: 'E: Could not open lock file /var/lib/apt/lists/lock - open (13: Permission denied)\nE: Unable to lock directory /var/lib/apt/lists/\n', code: 100 }
  if (verb === 'update') return { m: alpine ? m : withEntries(m, { [lists]: '' }), out: alpine ? 'OK: 25395 distinct packages available\n' : 'Get:1 http://deb.debian.org/debian trixie InRelease [140 kB]\nReading package lists...\n', weight: alpine ? 2.4 : 19.8, seconds: 3.2 }
  if (verb !== 'install' && verb !== 'add') return verb === 'clean' || verb === 'autoremove' || verb === 'upgrade' ? {} : { err: `тренажёр: ${name} здесь умеет update и ${alpine ? 'add' : 'install'}\n`, code: 1 }
  if (!alpine && !m.disk[lists]) return { err: `${rest.map((item) => `E: Unable to locate package ${item}\n`).join('')}`, code: 100, seconds: 0.4 }
  if (!alpine && ctx.stdin === null && !args.some((word) => /^-(y|qy|yq|yqq|qqy)$|^--yes$|^--assume-yes$/.test(word))) return { out: 'Do you want to continue? [Y/n] Abort.\n', code: 1, seconds: 0.9 }
  const odd = rest.find((item) => !PACKAGES[item] && Object.keys(PACKAGES).some((known) => nearly(known, item)))
  if (odd) return { err: alpine ? `ERROR: unable to select packages:\n  ${odd} (no such package):\n    required by: world[${odd}]\n` : `E: Unable to locate package ${odd}\n`, code: alpine ? 1 : 100, seconds: 1.2 }
  const tools = rest.flatMap((item) => PACKAGES[item]?.[0] ?? [])
  return { m: withEntries(m, Object.fromEntries(tools.map((tool) => [`/usr/bin/${tool}`, '']))), out: rest.map((item) => `${alpine ? 'Installing' : 'Setting up'} ${item} ...\n`).join(''), weight: rest.reduce((sum, item) => sum + (PACKAGES[item]?.[1] ?? 12), 0), seconds: 4 + rest.length * 1.7 }
}

function addUser({ m, args, name }: Ctx): Local {
  const who = args.filter((word, index) => !word.startsWith('-') && !/^-(u|g|G|h|s|d|c)$|^--(uid|gid|home|shell|groups?)$/.test(args[index - 1] ?? '')).at(-1)
  if (!who || name.includes('group')) return {}
  const users = usersIn(textOf(m, '/etc/passwd'))
  if (users[who]) return { err: `${name}: user '${who}' already exists\n`, code: 9 }
  const given = args[args.findIndex((word) => word === '-u' || word === '--uid') + 1]
  const uid = /^\d+$/.test(given ?? '') ? Number(given) : Math.max(999, ...Object.values(users).map((user) => (user.uid < 60_000 ? user.uid : 0))) + 1
  return { m: withEntries(m, { '/etc/passwd': `${textOf(m, '/etc/passwd')}${who}:x:${uid}:${uid}::/home/${who}:/bin/sh\n` }) }
}

function npm({ m, args }: Ctx): Local {
  const at = (name: string) => m.disk[`${m.cwd === '/' ? '' : m.cwd}/${name}`]
  if (!at('package.json')) return { err: `npm error code ENOENT\nnpm error syscall open\nnpm error path ${m.cwd}/package.json\nnpm error enoent Could not read package.json\n`, code: 254, seconds: 0.4 }
  if (args[0] === 'ci' && !at('package-lock.json')) return { err: 'npm error code EUSAGE\nnpm error The `npm ci` command can only install with an existing package-lock.json\n', code: 1, seconds: 0.5 }
  if (args[0] === 'ci' || args[0] === 'install') return { m: withEntries(m, { [`${m.cwd}/node_modules/`]: '' }), out: 'added 214 packages in 31s\n', weight: 148, seconds: 31.4 }
  if (args[0] === 'run' && args[1] === 'build') return at('node_modules') ? { m: withEntries(m, { [`${m.cwd}/dist/index.html`]: '<!doctype html>\n<h1>Кружки для тех, кто дежурит</h1>\n' }), out: '✓ built in 4.12s\n', weight: 1.4, seconds: 6.2 } : { err: 'sh: 1: vite: not found\n', code: 127, seconds: 0.4 }
  return { err: 'тренажёр: npm здесь умеет ci, install и run build\n', code: 1 }
}

const python = ({ m, args }: Ctx): Local => (/^(-V|--version)$/.test(args[0] ?? '') ? { out: `Python ${pyVersion(m)}\n` } : { err: 'тренажёр: выполнять код Python внутри контейнера здесь нельзя, только узнать версию: python --version\n', code: 1 })
const named = (m: Machine) => usersIn(textOf(m, '/etc/passwd'))[m.user] !== undefined

const OWN: Record<string, Tool> = {
  env: ({ m }) => ({ out: Object.entries(m.vars).map(([name, value]) => `${name}=${value}\n`).join('') }),
  printenv: ({ m, args: [name] }) => (name ? (m.vars[name] === undefined ? { code: 1 } : { out: `${m.vars[name]}\n` }) : { out: Object.entries(m.vars).map(([key, value]) => `${key}=${value}\n`).join('') }),
  // Номеру без записи в /etc/passwd имени не положено.
  whoami: ({ m }) => (named(m) ? { out: `${m.user}\n` } : { err: `whoami: cannot find name for user ID ${m.user}\n`, code: 1 }),
  id: ({ m }) => {
    const user = m.users[m.user]!
    const group = user.groups[0] === 'root' ? '0(root)' : named(m) ? `${user.uid}(${m.user})` : user.groups[0]!
    return { out: `uid=${user.uid}${named(m) ? `(${m.user})` : ''} gid=${group} groups=${group}\n` }
  },
  hostname: ({ m }) => ({ out: `${m.host}\n` }),
  date: ({ m }) => {
    const { weekday, month, day, year } = parts(m.now)
    return { out: `${weekday} ${month} ${String(day).padStart(2)} ${clock(m.now)} UTC ${year}\n` }
  },
  sleep: ({ m, args }) => ({ m: { ...m, now: m.now + (Number.parseFloat(args[0] ?? '0') || 0) * 1000 } }),
  // Своего ядра у контейнера нет: он показывает ядро сервера.
  uname: ({ m, args }) => ({ out: args.includes('-a') ? `Linux ${m.host} ${KERNEL} #91-Ubuntu SMP PREEMPT_DYNAMIC x86_64 GNU/Linux\n` : args.includes('-r') ? `${KERNEL}\n` : 'Linux\n' }),
  nproc: ({ m }) => ({ out: `${m.cpus}\n` }),
  true: () => ({}),
  false: () => ({ code: 1 }),
  test: ({ m, args: [kind, path = ''] }) => {
    const found = find(m, path, m.user)
    return { code: !isError(found) && (kind === '-e' || (kind === '-f' && found.node.kind === 'file') || (kind === '-d' && found.node.kind === 'dir')) ? 0 : 1 }
  },
  pip,
  python,
  python3: python,
  npm,
  'apt-get': packages,
  apt: packages,
  apk: packages,
  useradd: addUser,
  adduser: addUser,
  groupadd: addUser,
  addgroup: addUser,
}

const SHARED = { ...fileCommands, ...textCommands }

/** Выполнить команду комнаты. null - это не из них: нужна сеть, база или сам контейнер. */
export function runLocal(m: Machine, name: string, args: string[], stdin: string | null, tty: boolean): Local | null {
  const tool = OWN[name] ?? SHARED[name]?.run
  return tool ? tool({ m, name, args, user: m.user, env: m.vars, stdin, tty }) : null
}
