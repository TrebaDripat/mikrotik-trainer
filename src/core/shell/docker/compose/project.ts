import { tokenize } from '@/shared/bench/tokens'
import { absolute, exists, isError, parentOf, readFile, textOf } from '../../fs'
import { parseEnv } from '../../systemd'
import type { Machine } from '../../types'
import { seconds } from '../dockerfile'
import { parseMemory, parseMount, parsePort } from '../run-command'
import type { Container, Health, Mount } from '../types'
import { parseYaml, YamlError, type Yaml, type YamlMap } from './yaml'

/** compose.yaml, каким его понял Compose: переменные подставлены, короткие записи развёрнуты, ошибки найдены. */

export type Condition = 'service_started' | 'service_healthy' | 'service_completed_successfully'
export interface Service {
  name: string
  image: string
  build: { context: string; dockerfile?: string; args: Record<string, string>; target?: string } | null
  cmd?: string[]
  entrypoint?: string[]
  env: Record<string, string>
  ports: Container['ports']
  mounts: Mount[]
  loose: string[]
  depends: Record<string, Condition>
  /** undefined - какая в образе, null - выключена. */
  health?: Health | null
  restart: Container['restart']
  /** Имена сетей, какими их знает Docker: shop_default. */
  networks: string[]
  memLimit: number
  init: boolean
  containerName?: string
  user?: string
  workdir?: string
}
export interface Project {
  name: string
  dir: string
  file: string
  services: Service[]
  volumes: { key: string; name: string; external: boolean }[]
  networks: { key: string; name: string; external: boolean }[]
  /** Строки WARN перед ответом. */
  warnings: string[]
}
export interface Wrong {
  error: string
  code: number
}
export const isWrong = (value: Project | Wrong): value is Wrong => 'error' in value

class Bad extends Error {}
const bad = (text: string): never => {
  throw new Bad(text)
}

const FILES = ['compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml']
/** Файл ищут в этой папке, потом в папках выше. */
function findFile(m: Machine): string | null {
  for (let dir = m.cwd; ; dir = parentOf(dir)) {
    const name = FILES.find((item) => exists(m, `${dir === '/' ? '' : dir}/${item}`))
    if (name) return `${dir === '/' ? '' : dir}/${name}`
    if (dir === '/') return null
  }
}

const asMap = (value: Yaml | undefined): YamlMap => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {})
const asList = (value: Yaml | undefined): Yaml[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value])
const words = (value: Yaml | undefined): string[] | undefined => {
  if (value === undefined || value === null) return undefined
  if (Array.isArray(value)) return value.map(String)
  return tokenize(String(value)).tokens.flatMap((token) => (token.kind === 'word' ? [token.pieces.map((piece) => piece.text).join('')] : [token.text]))
}

const TOP = ['name', 'version', 'services', 'volumes', 'networks', 'secrets', 'configs', 'include']
const KEYS = 'image build command entrypoint environment env_file ports expose volumes depends_on healthcheck restart networks mem_limit container_name init user working_dir deploy labels logging hostname platform cap_drop cap_add security_opt read_only stop_grace_period stop_signal stdin_open tty extra_hosts pull_policy ulimits cpus develop network_mode secrets configs profiles tmpfs extends sysctls'.split(' ')
/** Настоящие ключи Compose, которые меняют поведение, а здесь не работают: лучше сказать сразу. */
const BEYOND = ['secrets', 'configs', 'profiles', 'tmpfs', 'extends', 'extra_hosts']

export function loadProject(m: Machine, user: string, shell: Record<string, string>, { file, name }: { file?: string; name?: string } = {}): Project | Wrong {
  const path = file ? absolute(m, file) : findFile(m)
  if (!path) return { error: 'no configuration file provided: not found', code: 14 }
  const source = readFile(m, path, user)
  if (isError(source)) return { error: `open ${path}: ${source === 'EACCES' ? 'permission denied' : 'no such file or directory'}`, code: 14 }
  const dir = parentOf(path)
  const warnings: string[] = []
  const dotEnv = parseEnv(textOf(m, `${dir === '/' ? '' : dir}/.env`))
  const known = { ...dotEnv, ...shell }

  const interpolate = (text: string): string =>
    text.replace(/\$(?:(\$)|\{(\w+)(?::?([-?])([^}]*))?\}|(\w+))/g, (_, dollar: string | undefined, braced: string | undefined, sign: string | undefined, extra: string | undefined, bare: string | undefined) => {
      if (dollar) return '$'
      const key = braced ?? bare ?? ''
      if (known[key]) return known[key]!
      if (sign === '-') return extra ?? ''
      if (sign === '?') return bad(`required variable ${key} is missing a value: ${extra}`)
      const line = `The "${key}" variable is not set. Defaulting to a blank string.`
      if (known[key] === undefined && !warnings.includes(line)) warnings.push(line)
      return known[key] ?? ''
    })
  const fill = (value: Yaml): Yaml => (typeof value === 'string' ? interpolate(value) : Array.isArray(value) ? value.map(fill) : typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item)])) : value)

  try {
    const root = asMap(fill(parseYaml(source.text)))
    const invalid = (text: string) => bad(`validating ${path}: ${text}`)
    if ('version' in root) warnings.push(`${path}: the attribute \`version\` is obsolete, it will be ignored, please remove it to avoid potential confusion`)
    const odd = Object.keys(root).find((key) => !TOP.includes(key) && !key.startsWith('x-'))
    if (odd) invalid(`additional properties '${odd}' not allowed`)
    if (Object.keys(asMap(root.services)).length === 0) bad(root.services === undefined ? 'empty compose file' : 'services must be a mapping')
    const project = (name ?? (typeof root.name === 'string' ? root.name : dir.split('/').at(-1)!)).toLowerCase().replace(/[^a-z0-9_-]/g, '')
    const shared = (key: 'volumes' | 'networks') => Object.entries(asMap(root[key])).map(([id, value]) => ({ key: id, name: String(asMap(value).name ?? (asMap(value).external ? id : `${project}_${id}`)), external: asMap(value).external === true }))
    const volumes = shared('volumes')
    const networks = shared('networks')

    const service = (id: string, value: Yaml): Service => {
      const data = asMap(value)
      const unknown = Object.keys(data).find((key) => !KEYS.includes(key) && !key.startsWith('x-'))
      if (unknown) invalid(`services.${id} additional properties '${unknown}' not allowed`)
      const beyond = Object.keys(data).find((key) => BEYOND.includes(key))
      if (beyond) throw new YamlError(`тренажёр: ключ ${beyond} у службы ${id} здесь не работает, в настоящем Compose он есть`)
      if (!data.image && !data.build) bad(`service "${id}" has neither an image nor a build context specified: invalid compose project`)

      const env: Record<string, string> = {}
      for (const item of asList(data.env_file)) {
        const given = typeof item === 'string' ? item : String(asMap(item).path ?? '')
        const at = absolute(m, given, dir)
        if (!exists(m, at)) bad(`env file ${at} not found: stat ${at}: no such file or directory`)
        const text = readFile(m, at, user)
        if (isError(text)) bad(`open ${at}: permission denied`)
        else Object.assign(env, parseEnv(text.text))
      }
      const own = Array.isArray(data.environment) ? data.environment.map((item) => [String(item).split('=')[0]!, String(item).includes('=') ? String(item).split('=').slice(1).join('=') : null] as const) : Object.entries(asMap(data.environment))
      for (const [key, item] of own) {
        if (item !== null) env[key] = String(item)
        else if (known[key] !== undefined) env[key] = known[key]!
      }

      const mounts: Mount[] = []
      const loose: string[] = []
      for (const item of asList(data.volumes)) {
        const long = asMap(item)
        const text = typeof item === 'string' ? item : `${String(long.source ?? '')}:${String(long.target ?? '')}${long.read_only ? ':ro' : ''}`
        const mount = parseMount({ ...m, cwd: dir }, text)
        if ('error' in mount) bad(mount.error)
        else if ('loose' in mount) loose.push(mount.loose)
        else if (mount.kind === 'bind') mounts.push(mount)
        else {
          const declared = volumes.find((volume) => volume.key === mount.from)
          if (!declared) bad(`service "${id}" refers to undefined volume ${mount.from}: invalid compose project`)
          else mounts.push({ ...mount, from: declared.name })
        }
      }

      const ports = asList(data.ports).map((item, index) => {
        const long = asMap(item)
        const port = parsePort(typeof item === 'object' ? `${long.host_ip ? `${String(long.host_ip)}:` : ''}${long.published ? `${String(long.published)}:` : ''}${String(long.target)}` : String(item))
        return typeof port === 'string' ? invalid(`services.${id}.ports.${index} ${port}`) : port
      })

      const depends: Record<string, Condition> = Array.isArray(data.depends_on) ? Object.fromEntries(data.depends_on.map((item) => [String(item), 'service_started' as const])) : Object.fromEntries(Object.entries(asMap(data.depends_on)).map(([key, item]) => [key, String(asMap(item).condition ?? 'service_started') as Condition]))

      const check = asMap(data.healthcheck)
      const test = Array.isArray(check.test) ? check.test.map(String) : check.test === undefined ? [] : ['CMD-SHELL', String(check.test)]
      const health = data.healthcheck === undefined ? undefined : check.disable === true || test[0] === 'NONE' ? null : { test: test[0] === 'CMD-SHELL' ? ['sh', '-c', test.slice(1).join(' ')] : test[0] === 'CMD' ? test.slice(1) : test, interval: seconds(String(check.interval ?? '30s')), startPeriod: seconds(String(check.start_period ?? '0s')), retries: Number(check.retries ?? 3) }

      const [restart = 'no'] = String(data.restart ?? 'no').split(':')
      if (!['no', 'false', 'always', 'unless-stopped', 'on-failure'].includes(restart)) invalid(`services.${id}.restart unknown policy '${restart}'`)
      const wanted = Array.isArray(data.networks) ? data.networks.map(String) : Object.keys(asMap(data.networks))
      const joined = (wanted.length > 0 ? wanted : ['default']).map((key) => {
        const declared = networks.find((network) => network.key === key)
        if (declared) return declared.name
        if (key !== 'default') bad(`service "${id}" refers to undefined network ${key}: invalid compose project`)
        networks.push({ key: 'default', name: `${project}_default`, external: false })
        return `${project}_default`
      })
      const build = data.build === undefined || data.build === null ? null : asMap(data.build)
      const limit = data.mem_limit ?? asMap(asMap(asMap(data.deploy).resources).limits).memory
      return {
        name: id,
        image: String(data.image ?? `${project}-${id}`),
        build: build && { context: absolute(m, typeof data.build === 'string' ? data.build : String(build.context ?? '.'), dir), args: Object.fromEntries(Object.entries(asMap(build.args)).map(([key, item]) => [key, String(item)])), ...(build.dockerfile !== undefined && { dockerfile: String(build.dockerfile) }), ...(build.target !== undefined && { target: String(build.target) }) },
        cmd: words(data.command),
        entrypoint: words(data.entrypoint),
        env, ports, mounts, loose, depends, health,
        restart: (restart === 'false' ? 'no' : restart) as Container['restart'],
        networks: data.network_mode === 'host' ? ['host'] : joined,
        memLimit: limit === undefined || limit === null ? 0 : parseMemory(String(limit)),
        init: data.init === true,
        ...(data.container_name !== undefined && { containerName: String(data.container_name) }),
        ...(data.user !== undefined && { user: String(data.user) }),
        ...(data.working_dir !== undefined && { workdir: String(data.working_dir) }),
      }
    }
    const services = Object.entries(asMap(root.services)).map(([id, value]) => service(id, value))
    for (const item of services) for (const need of Object.keys(item.depends)) if (!services.some((other) => other.name === need)) bad(`service "${item.name}" depends on undefined service "${need}": invalid compose project`)
    const sorted = inOrder(services)
    if (!sorted) return { error: `dependency cycle detected: ${services.map((item) => item.name).join(' -> ')}: invalid compose project`, code: 1 }
    return { name: project, dir, file: path, services: sorted, volumes, networks, warnings }
  } catch (error) {
    if (error instanceof YamlError) return { error: error.message.startsWith('тренажёр') ? error.message : `failed to parse ${path}: ${error.message}`, code: 15 }
    if (error instanceof Bad) return { error: error.message, code: 15 }
    throw error
  }
}

/** Сначала те, от кого зависят. null - зависимости замкнулись в круг. */
export function inOrder(services: Service[]): Service[] | null {
  const ready: Service[] = []
  let left = services
  while (left.length > 0) {
    const free = left.filter((item) => Object.keys(item.depends).every((need) => ready.some((done) => done.name === need)))
    if (free.length === 0) return null
    ready.push(...free)
    left = left.filter((item) => !free.includes(item))
  }
  return ready
}
