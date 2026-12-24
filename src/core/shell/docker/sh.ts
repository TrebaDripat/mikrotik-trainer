import { tokenize, type Op, type Word } from '@/shared/bench/tokens'
import { expandWord } from '../expand'
import type { Machine } from '../types'
import type { Image } from './types'

/** Оболочка внутри контейнера и на шаге сборки: sh -c '…' и RUN …. Трубы, стрелки, && и переменные; условий и циклов нет. */

// ---------- что есть в образе ----------

const COMMON = 'sh cat ls cp mv rm mkdir rmdir touch chmod chown ln head tail wc sort uniq cut tr tee df du stat date sleep env printenv id whoami pwd echo printf test true false uname nproc grep sed awk find tar hostname getent diff cd exit set export'.split(' ')
const DEBIAN = [...COMMON, 'bash', 'apt-get', 'apt', 'useradd', 'groupadd', 'adduser', 'addgroup']
const SYSTEM: Record<Image['base'], string[]> = {
  debian: DEBIAN,
  ubuntu: DEBIAN,
  alpine: [...COMMON, 'apk', 'ping', 'wget', 'nslookup', 'ps', 'vi', 'less', 'adduser', 'addgroup'],
  none: [],
}

/** Есть ли внутри такая программа. Установленные при сборке лежат файлами в /usr/bin. */
export const hasTool = (image: Pick<Image, 'base' | 'tools'> | undefined, files: Record<string, string>, name: string) =>
  image !== undefined && (SYSTEM[image.base].includes(name) || image.tools.includes(name) || `/usr/bin/${name}` in files || `/usr/local/bin/${name}` in files)

// ---------- выполнение строки ----------

export interface Done<S> {
  state: S
  out: string
  err: string
  code: number
}

/** Где выполняется строка. S - то, что команды меняют: сервер с контейнером или слой будущего образа. */
export interface Room<S> {
  /** Машина изнутри: по ней подставляются переменные и звёздочки. */
  look: (state: S, cwd: string) => Machine
  run: (state: S, words: string[], cwd: string, stdin: string | null, tty: boolean) => Done<S>
  /** Записать файл после стрелки; строка - почему не вышло. */
  write: (state: S, path: string, text: string, append: boolean, cwd: string) => S | { why: string }
}

interface Stage {
  words: Word[]
  redirects: { op: Op['text']; to: Word | null }[]
}

const LOOPS = /^(if|for|while|case|until|then|else|fi|do|done)$/

export function shell<S>(start: S, line: string, cwd: string, room: Room<S>, { who = 'sh: 1', stdin = null as string | null, tty = false } = {}): Done<S> {
  const { tokens, error } = tokenize(line)
  if (error) return { state: start, out: '', err: `${who}: Syntax error: Unterminated quoted string\n`, code: 2 }
  let state = start
  let at = cwd
  let out = ''
  let err = ''
  let code = 0
  let when: '&&' | '||' | ';' = ';'
  let stage: Stage = { words: [], redirects: [] }
  let stages: Stage[] = []

  const pipeline = () => {
    const list = [...stages, stage].filter((item) => item.words.length > 0)
    stage = { words: [], redirects: [] }
    stages = []
    if (list.length === 0 || (when === '&&' && code !== 0) || (when === '||' && code === 0)) return
    let input = stdin
    list.forEach(({ words: raw, redirects }, index) => {
      const last = index === list.length - 1
      const inner = room.look(state, at)
      const scope = { m: inner, user: inner.user, params: ['sh'], strict: false, capture: (text: string) => shell(state, text, at, room, { who }).out }
      // Переменные перед командой (DEBIAN_FRONTEND=… apt-get) на учебные программы не влияют.
      const all = raw.flatMap((word) => expandWord(word, scope))
      const from = all.findIndex((word) => !/^[A-Za-z_]\w*=/.test(word))
      const words = from < 0 ? [] : all.slice(from)
      const [name = ''] = words
      if (name === '' || name === 'set' || name === 'export') return
      if (LOOPS.test(name)) {
        err += 'тренажёр: условия и циклы оболочка в контейнере не выполняет\n'
        code = 2
        return
      }
      if (name === 'cd') {
        at = words[1]?.startsWith('/') ? words[1] : `${at === '/' ? '' : at}/${words[1] ?? ''}`
        code = 0
        return
      }
      const targets = redirects.map(({ op, to }) => ({ op, path: to ? (expandWord(to, scope)[0] ?? '') : '' }))
      const outTo = targets.find(({ op }) => op === '>' || op === '>>' || op === '&>')
      const errTo = targets.find(({ op }) => op === '2>' || op === '2>>') ?? (outTo?.op === '&>' ? outTo : undefined)
      const done = room.run(state, words, at, input, tty && last && !outTo)
      state = done.state
      code = done.code
      const joined = targets.some(({ op }) => op === '2>&1')
      let text = joined && (outTo || !last) ? done.err + done.out : done.out
      if (!joined || (!outTo && last)) {
        if (!errTo) err += done.err
      }
      if (outTo) {
        if (outTo.path !== '/dev/null') {
          const written = room.write(state, outTo.path, text, outTo.op === '>>', at)
          if (typeof written === 'object' && written !== null && 'why' in written) {
            err += `${who}: cannot create ${outTo.path}: ${(written as { why: string }).why}\n`
            code = 2
          } else state = written as S
        }
        text = ''
      }
      if (last) out += text
      input = text
    })
  }

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!
    if (token.kind === 'word') stage.words.push(token)
    else if (token.text === '|') {
      stages.push(stage)
      stage = { words: [], redirects: [] }
    } else if (token.text === '&&' || token.text === '||' || token.text === ';' || token.text === '&') {
      pipeline()
      when = token.text === '&' ? ';' : token.text
    } else {
      const next = tokens[index + 1]
      const takes = token.text !== '2>&1' && next?.kind === 'word'
      stage.redirects.push({ op: token.text, to: takes ? next : null })
      if (takes) index++
    }
  }
  pipeline()
  return { state, out, err, code }
}
