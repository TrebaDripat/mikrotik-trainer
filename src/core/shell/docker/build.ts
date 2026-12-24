import { absolute, bytes, find, FS_TEXT, isError, readFile, writeFile } from '../fs'
import type { Machine } from '../types'
import { contextFiles, copyFiles, type Source } from './context'
import { excerpt, isTrouble, parseDockerfile, parseHealth, parsePairs, substituteArgs, type Dockerfile, type Line, type Stage, type Trouble } from './dockerfile'
import { diskOf, roomOf, usersIn, whoIs } from './inner'
import { remoteImage } from './library'
import { paintBuild, type Vertex } from './progress'
import { hasTool, shell, type Room } from './sh'
import { dockerOf, findImage, longRef, putImage, save } from './state'
import { hex } from './text'
import { runLocal } from './tools'
import type { Image, Layer } from './types'

/**
 * Сборка образа. Ключ кэша у шага складывается из ключа шага выше и того, что важно самому шагу: у RUN это текст команды
 * и переменные, у COPY - содержимое файлов. Промах на одной строке меняет ключи всех следующих, и они идут заново.
 */
export interface BuildAsk {
  context: string
  file?: string
  tags: string[]
  args: Record<string, string>
  noCache: boolean
  target?: string
  user: string
}

/** Этап по ходу сборки: будущий образ и его файлы. */
interface Draft {
  image: Image
  key: string
  args: Record<string, string>
  /** Хоть один шаг пришлось делать заново. */
  fresh: boolean
}
interface Work {
  draft: Draft
  weight: number
  seconds: number
}

class Failed extends Error {
  trouble: Trouble
  constructor(trouble: Trouble) {
    super(trouble.text)
    this.trouble = trouble
  }
}

const MB = 1e6

/** Комната шага RUN: файлы прошлых слоёв, пользователь и переменные этапа. */
function roomFor(m: Machine, { image, args }: Draft, cwd: string): Machine {
  const users = usersIn(image.files['/etc/passwd'] ?? '')
  const who = whoIs(users, image.user) ?? { name: 'root', user: users.root! }
  return roomOf(m, diskOf(image.files, m.now), { ...users, [who.name]: who.user }, { user: who.name, env: { ...args, ...image.env, HOME: who.user.home }, cwd })
}
const filesFrom = (m: Machine): Record<string, string> => Object.fromEntries(Object.entries(m.disk).map(([path, node]) => (node.kind === 'file' ? [path, node.text] : [path === '/' ? '/' : `${path}/`, ''])))

const room = (m: Machine): Room<Work> => ({
  look: ({ draft }, cwd) => roomFor(m, draft, cwd),
  run: (work, words, cwd, stdin, tty) => {
    const [name = '', ...args] = words
    const inner = roomFor(m, work.draft, cwd)
    const base = name.replace(/^\/(usr\/)?(local\/)?s?bin\//, '')
    if (!hasTool(work.draft.image, work.draft.image.files, base)) return { state: work, out: '', err: `/bin/sh: 1: ${name}: not found\n`, code: 127 }
    const done = runLocal(inner, base, args, stdin, tty)
    if (!done) return { state: work, out: '', err: `тренажёр: выполнить ${name} при сборке здесь нельзя\n`, code: 1 }
    const files = done.m && done.m.disk !== inner.disk ? filesFrom(done.m) : work.draft.image.files
    return { state: { draft: { ...work.draft, image: { ...work.draft.image, files } }, weight: work.weight + (done.weight ?? 0), seconds: work.seconds + (done.seconds ?? 0.1) }, out: done.out ?? '', err: done.err ?? '', code: done.code ?? 0 }
  },
  write: (work, path, text, append, cwd) => {
    const next = writeFile(roomFor(m, work.draft, cwd), path, text, 'root', append)
    return isError(next) ? { why: FS_TEXT[next] } : { ...work, draft: { ...work.draft, image: { ...work.draft.image, files: filesFrom(next) } } }
  },
})

const layerOf = (created: number, key: string, step: string, size: number, packed = size * 0.36): Layer => ({ id: hex(`слой ${key}`), step, size: Math.round(size), packed: Math.round(packed), created })

/** Собрать. Текст на экране одинаков и для docker build, и для docker compose build. */
export function build(m: Machine, ask: BuildAsk, plain: boolean): { m: Machine; image: Image | null; text: string } {
  const root = absolute(m, ask.context)
  const dir = find(m, root, ask.user)
  if (isError(dir) || dir.node.kind !== 'dir') return { m, image: null, text: `ERROR: failed to build: unable to prepare context: path "${ask.context}" not found\n` }
  const name = ask.file ?? 'Dockerfile'
  const source = readFile(m, name.startsWith('/') ? name : ask.file ? absolute(m, name) : `${dir.path}/${name}`, ask.user)
  const steps: Vertex[] = [{ name: `[internal] load build definition from ${name.split('/').at(-1)}`, seconds: 0, notes: [[`transferring dockerfile: ${isError(source) ? 2 : bytes(source.text)}B`, 0]] }]
  const text = isError(source) ? '' : source.text
  const seen = new Set(ask.noCache ? [] : dockerOf(m).cache)
  const learned = new Set<string>()
  const warnings: string[] = []

  try {
    if (isError(source)) throw new Failed({ text: `failed to read dockerfile: open ${name}: ${FS_TEXT[source].toLowerCase()}` })
    const file = parseDockerfile(text)
    if (isTrouble(file)) throw new Failed(file)
    const draft = buildStages(m, file, contextFiles(m, dir.path), ask, { steps, seen, learned, warnings })
    const content = { layers: draft.image.layers.map((layer) => layer.id), cmd: draft.image.cmd, entrypoint: draft.image.entrypoint, env: draft.image.env, user: draft.image.user, expose: draft.image.expose, health: draft.image.health }
    const id = hex(JSON.stringify(content))
    const image: Image = { ...draft.image, id, tags: ask.tags, created: dockerOf(m).images.find((item) => item.id === id)?.created ?? m.now }
    const export_ = draft.fresh ? 0.4 + draft.image.layers.filter((layer) => learned.has(layer.id)).reduce((sum, layer) => sum + layer.size, 0) / (90 * MB) : 0
    steps.push({ name: 'exporting to image', seconds: export_, notes: [['exporting layers', export_ * 0.7], [`exporting manifest list sha256:${id}`, 0], ...ask.tags.map((tag): [string, number] => [`naming to ${longRef(tag)}`, 0]), ...ask.tags.map((tag): [string, number] => [`unpacking to ${longRef(tag)}`, export_ * 0.3])] })
    const spent = steps.reduce((sum, step) => sum + step.seconds, 0)
    const next = save(putImage({ ...m, now: m.now + Math.round(spent * 1000) + 200 }, image), { cache: [...new Set([...dockerOf(m).cache, ...learned])].slice(-400) })
    return { m: next, image: findImage(next, id)!, text: paintBuild(steps, plain) + (warnings.length > 0 ? `\n ${warnings.length} warning${warnings.length > 1 ? 's' : ''} found (use docker --debug to expand):\n${warnings.map((line) => ` - ${line}\n`).join('')}` : '') }
  } catch (error) {
    if (!(error instanceof Failed)) throw error
    const { trouble } = error
    const spent = steps.reduce((sum, step) => sum + step.seconds, 0)
    const ours = trouble.text.startsWith('тренажёр')
    // Удачные шаги до ошибки остаются в кэше: после правки сборка продолжится с того же места.
    return { m: save({ ...m, now: m.now + Math.round(spent * 1000) + 200 }, { cache: [...new Set([...dockerOf(m).cache, ...learned])].slice(-400) }), image: null, text: `${paintBuild(steps, plain)}${trouble.lines ? excerpt(text, trouble.lines, name.split('/').at(-1)!) : ''}${ours ? '' : 'ERROR: failed to build: failed to solve: '}${trouble.text}\n` }
  }
}

interface Desk {
  steps: Vertex[]
  /** Ключи, которые кэш уже знает, и те, что появились в этой сборке. */
  seen: Set<string>
  learned: Set<string>
  warnings: string[]
}

function buildStages(m: Machine, file: Dockerfile, context: Source, ask: BuildAsk, desk: Desk): Draft {
  const { stages } = file
  const index = ask.target ? stages.findIndex((stage) => stage.name === ask.target!.toLowerCase()) : stages.length - 1
  if (index < 0) throw new Failed({ text: `target stage "${ask.target}" could not be found` })
  const byName = (name: string) => stages.findIndex((stage, at) => stage.name === name.toLowerCase() || String(at) === name)
  // Собираются только те этапы, которые нужны последнему.
  const needed = new Set<number>()
  const want = (at: number) => {
    if (at < 0 || needed.has(at)) return
    needed.add(at)
    want(stages.findIndex((stage, other) => other < at && stage.name !== '' && stage.name === stages[at]!.base.toLowerCase()))
    for (const line of stages[at]!.lines) if (line.name === 'COPY' && line.flags.from) want(byName(line.flags.from))
  }
  want(index)
  const list = [...needed].sort((a, b) => a - b)
  const scope = { ...file.args, ...ask.args }
  const outside = new Map<string, Image>()
  for (const at of list) {
    const stage = stages[at]!
    const base = substituteArgs(stage.base, scope)
    if (base === 'scratch' || outside.has(base) || stages.some((other, place) => place < at && other.name === base.toLowerCase())) continue
    const image = findImage(m, base) ?? remoteImage(base)
    const step: Vertex = { name: `[internal] load metadata for ${longRef(base)}`, seconds: findImage(m, base) ? 0 : 0.8 }
    desk.steps.push(step)
    if (typeof image === 'string' || 'note' in image) {
      step.failed = true
      if (typeof image !== 'string') throw new Failed({ text: `тренажёр: ${image.note}` })
      const why = image.startsWith('pull access') ? 'pull access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed' : `${longRef(base)}: not found`
      throw new Failed({ text: `${base}: failed to resolve source metadata for ${longRef(base)}: ${why}`, lines: [stage.head.from, stage.head.to] })
    }
    outside.set(base, image)
  }
  const ignore = m.disk[`${absolute(m, ask.context)}/.dockerignore`]
  desk.steps.push({ name: '[internal] load .dockerignore', seconds: 0, notes: [[`transferring context: ${ignore?.kind === 'file' ? bytes(ignore.text) : 2}B`, 0]] })
  if (list.some((at) => stages[at]!.lines.some((line) => (line.name === 'COPY' || line.name === 'ADD') && !line.flags.from))) {
    const mark = hex(`папка ${JSON.stringify(context)}`)
    const total = Object.values(context).reduce((sum, item) => sum + bytes(item.text), 0)
    const size = desk.seen.has(mark) ? Object.keys(context).length * 31 : total
    desk.learned.add(mark)
    desk.steps.push({ name: '[internal] load build context', seconds: 0, notes: [[`transferring context: ${size < 1000 ? `${size}B` : `${(size / 1000).toFixed(2)}kB`}`, 0]] })
  }
  const drafts = new Map<number, Draft>()
  for (const at of list) drafts.set(at, runStage(m, stages[at]!, { at, many: stages.length > 1, scope, stages, outside, drafts, context, byName }, desk))
  return drafts.get(index)!
}

interface Place {
  at: number
  many: boolean
  scope: Record<string, string>
  stages: Stage[]
  outside: Map<string, Image>
  drafts: Map<number, Draft>
  context: Source
  byName: (name: string) => number
}

const EMPTY: Image = { id: '', tags: [], created: 0, layers: [], cmd: [], entrypoint: [], env: { PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' }, user: '', workdir: '/', expose: [], files: {}, base: 'none', tools: [], volumes: [], health: null }
const SECRET = /(PASSWORD|SECRET|TOKEN|API_?KEY|PASSWD)/i

/** Пройти один этап сверху вниз. Номер получают только строки, которые добавляют файлы: FROM, WORKDIR, COPY, ADD и RUN. */
function runStage(m: Machine, stage: Stage, place: Place, desk: Desk): Draft {
  const { seen, learned, steps, warnings } = desk
  const base = substituteArgs(stage.base, place.scope)
  const parent = place.stages.findIndex((other, at) => at < place.at && other.name !== '' && other.name === base.toLowerCase())
  const image = parent >= 0 ? place.drafts.get(parent)!.image : (place.outside.get(base) ?? EMPTY)
  const total = 1 + stage.lines.filter((line) => ['WORKDIR', 'COPY', 'ADD', 'RUN'].includes(line.name)).length
  const label = (number: number) => `[${place.many ? `${stage.name || `stage-${place.at}`} ` : ''}${number}/${total}]`
  let number = 1
  const known = parent >= 0 ? place.drafts.get(parent)!.key : hex(`основа ${image.id}`)
  let draft: Draft = { image: { ...image, tags: [], id: '' }, key: known, args: {}, fresh: parent >= 0 ? place.drafts.get(parent)!.fresh : false }
  const packed = image.layers.reduce((sum, layer) => sum + layer.packed, 0)
  steps.push({ name: `${label(1)} FROM ${parent >= 0 ? base : `${longRef(base)}@sha256:${image.id}`}`, seconds: parent >= 0 || seen.has(known) || findImage(m, base) ? 0 : 0.6 + packed / (26 * MB) })
  learned.add(known)

  /** Шаг, который добавляет слой: взять готовым или сделать. */
  const layer = (line: Line, own: string, step: string, make: () => { next: Draft; size: number; packed?: number; seconds: number; log?: string[] }) => {
    const key = hex(`${draft.key}|${own}`)
    const cached = seen.has(key)
    const vertex: Vertex = { name: `${label(++number)} ${line.name} ${line.full}`, seconds: 0, cached }
    steps.push(vertex)
    const done = make()
    vertex.seconds = cached ? 0 : done.seconds
    vertex.log = done.log
    learned.add(key)
    draft = { ...done.next, key, fresh: draft.fresh || !cached, image: { ...done.next.image, layers: [...draft.image.layers, layerOf(m.now, key, step, done.size, done.packed)] } }
    learned.add(draft.image.layers.at(-1)!.id)
  }
  /** Строка, которая меняет только настройки: файлов не добавляет, номера не получает. */
  const setting = (step: string, change: Partial<Image>) => {
    draft = { ...draft, image: { ...draft.image, ...change, layers: [...draft.image.layers, { id: hex(`${draft.key}|${step}`), step, size: 0, packed: 0, created: m.now }] } }
  }

  for (const line of stage.lines) {
    const values = { ...draft.args, ...draft.image.env }
    const args = substituteArgs(line.args, line.name === 'RUN' || line.name === 'CMD' || line.name === 'ENTRYPOINT' ? {} : values)
    const fail = (message: string): never => {
      steps.at(-1)!.failed = true
      throw new Failed({ text: message, lines: [line.from, line.to] })
    }
    if (line.name === 'ARG') {
      const [name = '', value] = args.split('=')
      draft = { ...draft, args: { ...draft.args, [name]: place.scope[name] ?? value ?? '' } }
      if (SECRET.test(name)) warnings.push(`SecretsUsedInArgOrEnv: Do not use ARG or ENV instructions for sensitive data (ARG "${name}") (line ${line.from})`)
    } else if (line.name === 'ENV') {
      const pairs = parsePairs(args)
      for (const name of Object.keys(pairs)) if (SECRET.test(name)) warnings.push(`SecretsUsedInArgOrEnv: Do not use ARG or ENV instructions for sensitive data (ENV "${name}") (line ${line.from})`)
      setting(`ENV ${line.args}`, { env: { ...draft.image.env, ...pairs } })
    } else if (line.name === 'WORKDIR') {
      const path = args.startsWith('/') ? args : `${draft.image.workdir === '/' ? '' : draft.image.workdir}/${args}`
      layer(line, `WORKDIR ${path}`, `WORKDIR ${path}`, () => ({ next: { ...draft, image: { ...draft.image, workdir: path, files: { ...draft.image.files, [`${path}/`]: '' } } }, size: 4096, seconds: 0.1 }))
    } else if (line.name === 'COPY' || line.name === 'ADD') {
      const words = line.json ?? args.split(/\s+/)
      if (/^https?:/.test(words[0]!)) fail('тренажёр: качать файлы по адресу через ADD здесь нельзя')
      const other = line.flags.from
      const from = other === undefined ? null : place.byName(other)
      if (from !== null && !place.drafts.has(from)) fail(`${other}: failed to resolve source metadata for ${longRef(other!)}: pull access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed`)
      const source: Source = from === null ? place.context : Object.fromEntries(Object.entries(place.drafts.get(from)!.image.files).map(([path, body]) => [path.slice(1), { text: body, mode: 0, size: Math.max(4096, bytes(body)) }]))
      const copied = copyFiles(source, words, draft.image.workdir)
      if ('missing' in copied) {
        steps.push({ name: `${label(++number)} ${line.name} ${line.full}`, seconds: 0 })
        return fail(`failed to compute cache key: failed to calculate checksum of ref ${hex(draft.key, 25)}::${hex(`${draft.key}ref`, 25)}: "${copied.missing}": not found`)
      }
      layer(line, `COPY ${words.join(' ')} ${copied.mark}`, `COPY ${line.full} # buildkit`, () => ({ next: { ...draft, image: { ...draft.image, files: { ...draft.image.files, ...copied.files } } }, size: copied.size, seconds: 0.1 }))
    } else if (line.name === 'RUN') {
      layer(line, `RUN ${line.args} ${JSON.stringify([draft.args, draft.image.env, draft.image.user, draft.image.workdir])}`, `RUN /bin/sh -c ${line.args} # buildkit`, () => {
        const start: Work = { draft, weight: 0, seconds: 0.2 }
        const done = shell(start, (line.json ?? [line.args]).join(' '), draft.image.workdir, room(m), { who: '/bin/sh: 1' })
        const log = `${done.out}${done.err}`.split('\n').filter(Boolean)
        if (done.code !== 0) {
          Object.assign(steps.at(-1)!, { seconds: done.state.seconds, log })
          fail(`process "/bin/sh -c ${line.args}" did not complete successfully: exit code: ${done.code}`)
        }
        return { next: done.state.draft, size: done.state.weight * MB + 4096, packed: done.state.weight * MB * 0.52, seconds: done.state.seconds, log }
      })
    } else if (line.name === 'CMD' || line.name === 'ENTRYPOINT') {
      const words = line.json ?? ['/bin/sh', '-c', line.args]
      if (!line.json) warnings.push(`JSONArgsRecommended: JSON arguments recommended for ${line.name} to prevent unintended behavior related to OS signals (line ${line.from})`)
      const step = `${line.name} [${words.map((word) => `"${word}"`).join(' ')}]`
      // Свой ENTRYPOINT отменяет CMD, который достался от базового образа.
      setting(step, line.name === 'CMD' ? { cmd: words } : { entrypoint: words, cmd: stage.lines.some((item) => item.name === 'CMD' && item.from < line.from) ? draft.image.cmd : [] })
    } else if (line.name === 'EXPOSE') setting(`EXPOSE map[${args.split(/\s+/).map((port) => `${port.replace(/\/.*/, '')}/tcp:{}`).join(' ')}]`, { expose: [...new Set([...draft.image.expose, ...args.split(/\s+/).map((port) => Number.parseInt(port, 10))])] })
    else if (line.name === 'USER') setting(`USER ${args}`, { user: args })
    else if (line.name === 'VOLUME') setting(`VOLUME [${args}]`, { volumes: [...draft.image.volumes, ...(line.json ?? args.split(/\s+/))] })
    else if (line.name === 'HEALTHCHECK') setting(`HEALTHCHECK ${line.args}`, { health: parseHealth({ ...line, args }) })
    else setting(`${line.name} ${args}`, {})
  }
  return draft
}
