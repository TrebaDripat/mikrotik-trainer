import { blue, cyan, green } from '@/shared/bench/ansi'
import type { Manual } from '@/shared/bench/types'
import { isResult, parseArgs, notHere } from '../args'
import { human, listDate, parts, table, two } from '../format'
import { absolute, allowed, blocksOf, childrenOf, copyTree, exists, find, freeSpace, FS_TEXT, isError, join, makeDir, makeLink, modeText, moveTree, nameOf, parentOf, patchNode, readFile, remove, sizeOf, treeOf, usedSpace, writeFile, type FsError } from '../fs'
import type { Command, Ctx, FsNode, Machine, Result } from '../types'

export const topic = 'Файлы и папки'

const say = (name: string, text: string, code = 1): Result => ({ err: `${name}: ${text}\n`, code })
/** Кавычки у утилит разные: у ls и rm прямые, у mkdir - фигурные. Так и в настоящей Ubuntu. */
const curly = (path: string) => `‘${path}’`

/** Выполнить для каждого слова по очереди, собирая ошибки: одна неудача не останавливает остальные. */
function each(ctx: Ctx, items: string[], step: (m: Machine, item: string) => Machine | string): Result {
  let { m } = ctx
  let err = ''
  for (const item of items) {
    const next = step(m, item)
    if (typeof next === 'string') err += `${ctx.name}: ${next}\n`
    else m = next
  }
  return { m, err, code: err ? 1 : 0 }
}

const command = (manual: Manual, run: (ctx: Ctx, opts: Exclude<ReturnType<typeof parseArgs>, Result>) => Result, extra: Partial<Command> = {}): Command => ({
  ...extra,
  manual,
  run: (ctx) => {
    const opts = parseArgs(ctx, manual)
    return isResult(opts) ? opts : run(ctx, opts)
  },
})

// ---------- ls ----------

const paint = (name: string, node: FsNode) => (node.kind === 'dir' ? blue(name) : node.kind === 'link' ? cyan(name) : node.mode & 0o111 ? green(name) : name)

function listing(ctx: Ctx, entries: { name: string; node: FsNode }[], long: boolean, readable: boolean): string {
  if (!long) {
    if (!ctx.tty) return entries.map(({ name }) => `${name}\n`).join('')
    return entries.length === 0 ? '' : `${entries.map(({ name, node }) => paint(name, node)).join('  ')}\n`
  }
  const rows = entries.map(({ name, node }) => [
    modeText(node),
    String(node.kind === 'dir' ? 2 : 1),
    node.owner,
    node.group,
    readable ? human(sizeOf(node)) : String(sizeOf(node)),
    listDate(node.mtime, ctx.m.now),
    `${ctx.tty ? paint(name, node) : name}${node.kind === 'link' ? ` -> ${node.to}` : ''}`,
  ])
  return table(rows, { right: [1, 4] })
}

const ls = command(
  {
    about: 'показывает, что лежит в папке',
    flags: { '-l': 'подробно: права, владелец, размер, время', '-a': 'вместе со скрытыми, они начинаются с точки', '-h': 'размеры в понятных единицах', '-t': 'сначала свежие', '-r': 'в обратном порядке', '-S': 'сначала большие', '-d': 'саму папку, а не её содержимое', '-1': 'по одному в строке' },
    args: ['какую папку'],
  },
  (ctx, { has, rest }) => {
    const { m, user } = ctx
    let out = ''
    let err = ''
    const targets = rest.length > 0 ? rest : ['.']
    const files: { name: string; node: FsNode }[] = []
    const dirs: string[] = []
    for (const target of targets) {
      const found = find(m, target, user, !has('-l') || target.endsWith('/'))
      if (isError(found)) err += `ls: cannot access '${target}': ${FS_TEXT[found]}\n`
      else if (found.node.kind === 'dir' && !has('-d')) {
        if (allowed(m, user, found.node, 'r')) dirs.push(target)
        else err += `ls: cannot open directory '${target}': ${FS_TEXT.EACCES}\n`
      } else files.push({ name: target, node: found.node })
    }
    const order = (entries: { name: string; node: FsNode }[]) => {
      const sorted = has('-t') ? [...entries].sort((a, b) => b.node.mtime - a.node.mtime) : has('-S') ? [...entries].sort((a, b) => sizeOf(b.node) - sizeOf(a.node)) : entries
      return has('-r') ? [...sorted].reverse() : sorted
    }
    const tty = ctx.tty && !has('-1')
    out += listing({ ...ctx, tty }, order(files), has('-l'), has('-h'))
    dirs.forEach((target, index) => {
      const dir = find(m, target, user)
      if (isError(dir)) return
      const inside = childrenOf(m.disk, dir.path)
        .filter((name) => has('-a') || !name.startsWith('.'))
        .map((name) => ({ name, node: m.disk[join(dir.path, name)]! }))
      const shown = order(has('-a') ? [{ name: '.', node: dir.node }, { name: '..', node: m.disk[parentOf(dir.path)]! }, ...inside] : inside)
      if (targets.length > 1) out += `${index > 0 || files.length > 0 ? '\n' : ''}${target}:\n`
      if (has('-l')) {
        const blocks = shown.reduce((sum, { node }) => sum + blocksOf(node) / 1024, 0)
        out += `total ${has('-h') ? human(blocks * 1024) : blocks}\n`
      }
      out += listing({ ...ctx, tty }, shown, has('-l'), has('-h'))
    })
    return { out, err, code: err ? 2 : 0 }
  },
)

// ---------- чтение ----------

const cat = command({ about: 'показывает файл целиком', flags: { '-n': 'с номерами строк' }, args: ['какой файл'] }, ({ m, user, stdin }, { has, rest }) => {
  let out = ''
  let err = ''
  for (const target of rest.length > 0 ? rest : ['-']) {
    const file = target === '-' ? { text: stdin ?? '' } : readFile(m, target, user)
    if (isError(file)) err += `cat: ${target}: ${FS_TEXT[file]}\n`
    else out += file.text
  }
  if (has('-n')) out = out.replace(/\n$/, '').split('\n').map((line, index) => `${String(index + 1).padStart(6)}\t${line}\n`).join('')
  if (out && !out.endsWith('\n')) out += '\n'
  return { out, err, code: err ? 1 : 0 }
})

const stat = command({ about: 'всё о файле: права, владелец, время', args: ['какой файл'] }, ({ m, user }, { rest: [target] }) => {
  if (!target) return say('stat', 'missing operand')
  const found = find(m, target, user, false)
  if (isError(found)) return say('stat', `cannot statx '${target}': ${FS_TEXT[found]}`)
  const { node } = found
  const when = (at: number) => {
    const { year, monthNumber, day, hours, minutes, seconds } = parts(at)
    return `${year}-${two(monthNumber)}-${two(day)} ${two(hours)}:${two(minutes)}:${two(seconds)}.000000000 +0000`
  }
  const kind = node.kind === 'dir' ? 'directory' : node.kind === 'link' ? 'symbolic link' : sizeOf(node) === 0 ? 'regular empty file' : 'regular file'
  const id = (name: string) => String(m.users[name]?.uid ?? 0).padStart(5)
  return {
    out: `  File: ${target}\n  Size: ${String(sizeOf(node)).padEnd(10)}\tBlocks: ${String(blocksOf(node) / 512).padEnd(10)} IO Block: 4096   ${kind}\nAccess: (${node.mode.toString(8).padStart(4, '0')}/${modeText(node)})  Uid: (${id(node.owner)}/${node.owner.padStart(8)})   Gid: (${id(node.group)}/${node.group.padStart(8)})\nModify: ${when(node.mtime)}\n`,
  }
})

const charset = (body: string) => ([...body].some((letter) => letter.codePointAt(0)! > 127) ? 'Unicode text, UTF-8 text' : 'ASCII text')

const file = command({ about: 'говорит, что это за файл внутри', args: ['какой файл'] }, ({ m, user }, { rest }) => {
  const out = rest.map((target) => {
    const found = find(m, target, user, false)
    if (isError(found)) return `${target}: cannot open \`${target}' (${FS_TEXT[found]})\n`
    const { node } = found
    if (node.kind === 'dir') return `${target}: directory\n`
    if (node.kind === 'link') return `${target}: symbolic link to ${node.to}\n`
    if (node.text === '') return `${target}: empty\n`
    const crlf = node.text.includes('\r\n') ? ', with CRLF line terminators' : ''
    if (/^#!.*\b(bash|sh)\b/.test(node.text)) return `${target}: Bourne-Again shell script, ${charset(node.text)} executable${crlf}\n`
    if (/^#!.*python/.test(node.text)) return `${target}: Python script, ASCII text executable${crlf}\n`
    return `${target}: ${charset(node.text)}${crlf}\n`
  })
  return { out: out.join('') }
})

// ---------- хождение ----------

const cd: Command = {
  builtin: true,
  manual: { about: 'переходит в папку', args: ['куда: «..» это на уровень выше, «~» домой, «-» туда, где был'] },
  run: ({ m, args, user }) => {
    const [target = '~'] = args
    if (target === '-' && !m.oldCwd) return { err: '-bash: cd: OLDPWD not set\n', code: 1 }
    const to = target === '~' ? (m.users[m.user]?.home ?? '/') : target === '-' ? m.oldCwd : target
    const found = find(m, to, user)
    if (isError(found)) return { err: `-bash: cd: ${target}: ${FS_TEXT[found]}\n`, code: 1 }
    if (found.node.kind !== 'dir') return { err: `-bash: cd: ${target}: ${FS_TEXT.ENOTDIR}\n`, code: 1 }
    if (!allowed(m, user, found.node, 'x')) return { err: `-bash: cd: ${target}: ${FS_TEXT.EACCES}\n`, code: 1 }
    return { m: { ...m, cwd: found.path, oldCwd: m.cwd }, out: target === '-' ? `${found.path}\n` : '' }
  },
}

const pwd: Command = { builtin: true, manual: { about: 'говорит, в какой ты папке' }, run: ({ m }) => ({ out: `${m.cwd}\n` }) }

// ---------- изменения ----------

const touch = command({ about: 'создаёт пустой файл или обновляет время у готового', args: ['какой файл'] }, (ctx, { rest }) =>
  each(ctx, rest, (m, path) => {
    const found = find(m, path, ctx.user)
    const next = isError(found) ? writeFile(m, path, '', ctx.user) : allowed(m, ctx.user, found.node, 'w') ? patchNode(m, found.path, { mtime: m.now }) : ('EACCES' as const)
    return isError(next) ? `cannot touch '${path}': ${FS_TEXT[next]}` : next
  }),
)

const mkdir = command({ about: 'создаёт папку', flags: { '-p': 'вместе со всеми недостающими по дороге; готовая папка не ошибка' }, args: ['какую папку'] }, (ctx, { has, rest }) =>
  each(ctx, rest, (m, path) => {
    if (!has('-p')) {
      const next = makeDir(m, path, ctx.user)
      return isError(next) ? `cannot create directory ${curly(path)}: ${FS_TEXT[next]}` : next
    }
    let now = m
    let at = ''
    for (const part of absolute(m, path).split('/').filter(Boolean)) {
      at += `/${part}`
      if (exists(now, at)) continue
      const next = makeDir(now, at, ctx.user)
      if (isError(next)) return `cannot create directory ${curly(path)}: ${FS_TEXT[next]}`
      now = next
    }
    return now
  }),
)

const rmdir = command({ about: 'удаляет пустую папку', args: ['какую папку'] }, (ctx, { rest }) =>
  each(ctx, rest, (m, path) => {
    const found = find(m, path, ctx.user, false)
    if (isError(found)) return `failed to remove '${path}': ${FS_TEXT[found]}`
    if (found.node.kind !== 'dir') return `failed to remove '${path}': ${FS_TEXT.ENOTDIR}`
    if (childrenOf(m.disk, found.path).length > 0) return `failed to remove '${path}': ${FS_TEXT.ENOTEMPTY}`
    const next = remove(m, path, ctx.user)
    return isError(next) ? `failed to remove '${path}': ${FS_TEXT[next]}` : next
  }),
)

const rm = command({ about: 'удаляет файлы, корзины нет', flags: { '-r': 'папку вместе со всем, что внутри', '-f': 'молча: без вопросов и без ошибок о том, чего нет', '-R': 'то же, что -r' }, args: ['что удалить'] }, (ctx, { has, rest }) => {
  if (rest.length === 0 && !has('-f')) return say('rm', "missing operand\nTry 'rm --help' for more information.")
  // Настоящий rm тоже отказывается стирать корень.
  if (rest.some((path) => absolute(ctx.m, path) === '/')) return say('rm', "it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe")
  return each(ctx, rest, (m, path) => {
    const found = find(m, path, ctx.user, false)
    if (isError(found)) return has('-f') && found === 'ENOENT' ? m : `cannot remove '${path}': ${FS_TEXT[found]}`
    if (found.node.kind === 'dir' && !has('-r', '-R')) return `cannot remove '${path}': ${FS_TEXT.EISDIR}`
    const next = remove(m, path, ctx.user)
    return isError(next) ? `cannot remove '${path}': ${FS_TEXT[next]}` : next
  })
})

/** Куда ляжет источник: в папку под своим именем или под новым именем. */
function landing(m: Machine, source: string, target: string, user: string): string {
  const found = find(m, target, user)
  return !isError(found) && found.node.kind === 'dir' ? join(found.path, nameOf(absolute(m, source))) : absolute(m, target)
}

const cp = command({ about: 'копирует', flags: { '-r': 'папку вместе с содержимым', '-a': 'папку как есть: с правами, владельцем и временем', '-p': 'с правами и временем' }, args: ['что', 'куда'] }, (ctx, { has, rest }) => {
  const target = rest.at(-1)
  if (rest.length < 2 || !target) return say('cp', rest.length === 0 ? "missing file operand\nTry 'cp --help' for more information." : `missing destination file operand after '${rest[0]}'\nTry 'cp --help' for more information.`)
  return each(ctx, rest.slice(0, -1), (m, source) => {
    const found = find(m, source, ctx.user)
    if (isError(found)) return `cannot stat '${source}': ${FS_TEXT[found]}`
    if (found.node.kind === 'dir' && !has('-r', '-a')) return `-r not specified; omitting directory '${source}'`
    if (!allowed(m, ctx.user, found.node, 'r')) return `cannot open '${source}' for reading: ${FS_TEXT.EACCES}`
    const to = landing(m, source, target, ctx.user)
    if (to === found.path) return `'${source}' and '${target}' are the same file`
    const old = find(m, to, ctx.user)
    let next: Machine | FsError
    if (found.node.kind === 'file' && !isError(old) && old.node.kind === 'file') next = writeFile(m, to, found.node.text, ctx.user, false, found.node.size)
    else next = copyTree(m, found.path, to, ctx.user, has('-a', '-p') && ctx.user === 'root')
    return isError(next) ? `cannot create regular file '${target}': ${FS_TEXT[next]}` : next
  })
})

const mv = command({ about: 'переносит или переименовывает', flags: { '-f': 'не переспрашивать' }, args: ['что', 'куда'] }, (ctx, { rest }) => {
  const target = rest.at(-1)
  if (rest.length < 2 || !target) return say('mv', rest.length === 0 ? "missing file operand\nTry 'mv --help' for more information." : `missing destination file operand after '${rest[0]}'\nTry 'mv --help' for more information.`)
  return each(ctx, rest.slice(0, -1), (m, source) => {
    const found = find(m, source, ctx.user, false)
    if (isError(found)) return `cannot stat '${source}': ${FS_TEXT[found]}`
    const to = landing(m, source, target, ctx.user)
    if (to === found.path) return `'${source}' and '${target}' are the same file`
    if (treeOf(m.disk, found.path).includes(to)) return `cannot move '${source}' to a subdirectory of itself, '${target}'`
    const cleared = exists(m, to) ? remove(m, to, ctx.user) : m
    const next = isError(cleared) ? cleared : moveTree(cleared, found.path, to, ctx.user)
    return isError(next) ? `cannot move '${source}' to '${target}': ${FS_TEXT[next]}` : next
  })
})

const ln = command({ about: 'делает ссылку: второе имя файла', flags: { '-s': 'символическую: табличку «смотри туда»', '-f': 'заменить, если уже есть' }, args: ['на что', 'как назвать'] }, (ctx, { has, rest: [to, path] }) => {
  if (!to) return say('ln', 'missing file operand')
  if (!has('-s')) return notHere('жёсткие ссылки здесь не нужны, добавь ключ -s')
  const at = landing(ctx.m, to, path ?? '.', ctx.user)
  const base = has('-f') && exists(ctx.m, at) ? remove(ctx.m, at, ctx.user) : ctx.m
  const next = isError(base) ? base : makeLink(base, to, at, ctx.user)
  return isError(next) ? say('ln', `failed to create symbolic link '${path ?? nameOf(to)}': ${FS_TEXT[next]}`) : { m: next }
})

/** Новые права: 755, u+x, go-w, a=r. null - записано неверно. */
export function changeMode(mode: number, text: string): number | null {
  if (/^[0-7]{3,4}$/.test(text)) return parseInt(text, 8)
  let next = mode
  for (const part of text.split(',')) {
    const match = /^([ugoa]*)([+\-=])([rwxX]*)$/.exec(part)
    if (!match) return null
    const [, who = '', sign, letters = ''] = match
    let bits = 0
    for (const letter of letters) bits |= letter === 'r' ? 4 : letter === 'w' ? 2 : letter === 'X' ? (mode & 0o111 ? 1 : 0) : 1
    for (const target of who === '' || who.includes('a') ? 'ugo' : who) {
      const shift = target === 'u' ? 6 : target === 'g' ? 3 : 0
      if (sign === '+') next |= bits << shift
      else if (sign === '-') next &= ~(bits << shift)
      else next = (next & ~(7 << shift)) | (bits << shift)
    }
  }
  return next
}

const chmod: Command = {
  manual: { about: 'меняет права: кому читать, писать и запускать', flags: { '-R': 'папку и всё внутри' }, args: ['права: 755, 644 или u+x', 'у чего'] },
  run: (ctx) => {
    // У chmod первое слово может начинаться с минуса: chmod -x файл.
    const words = ctx.args.filter((word) => word !== '-R')
    const deep = words.length < ctx.args.length
    const [mode, ...rest] = words
    if (!mode) return say('chmod', "missing operand\nTry 'chmod --help' for more information.")
    if (rest.length === 0) return say('chmod', `missing operand after ‘${mode}’\nTry 'chmod --help' for more information.`)
    if (changeMode(0, mode) === null) return say('chmod', `invalid mode: ‘${mode}’\nTry 'chmod --help' for more information.`)
    return each(ctx, rest, (m, path) => {
      const found = find(m, path, ctx.user)
      if (isError(found)) return `cannot access '${path}': ${FS_TEXT[found]}`
      if (ctx.user !== 'root' && found.node.owner !== ctx.user) return `changing permissions of '${path}': ${FS_TEXT.EPERM}`
      return (deep ? treeOf(m.disk, found.path) : [found.path]).reduce((now, at) => patchNode(now, at, { mode: changeMode(now.disk[at]!.mode, mode)! }), m)
    })
  },
}

const chown = command({ about: 'меняет владельца', flags: { '-R': 'папку и всё внутри' }, args: ['кому: пользователь:группа', 'что'] }, (ctx, { has, rest: [who, ...targets] }) => {
  if (!who || targets.length === 0) return say('chown', who ? `missing operand after ‘${who}’\nTry 'chown --help' for more information.` : "missing operand\nTry 'chown --help' for more information.")
  const [owner = '', group] = who.split(':')
  if (owner && !ctx.m.users[owner]) return say('chown', `invalid user: ‘${who}’`)
  const groups = new Set(Object.values(ctx.m.users).flatMap((user) => user.groups))
  if (group && !groups.has(group)) return say('chown', `invalid group: ‘${who}’`)
  return each(ctx, targets, (m, path) => {
    const found = find(m, path, ctx.user)
    if (isError(found)) return `cannot access '${path}': ${FS_TEXT[found]}`
    if (ctx.user !== 'root') return `changing ownership of '${path}': ${FS_TEXT.EPERM}`
    const patch = { ...(owner && { owner }), ...(group !== undefined && { group: group || (ctx.m.users[owner]?.groups[0] ?? owner) }) }
    return (has('-R') ? treeOf(m.disk, found.path) : [found.path]).reduce((now, at) => patchNode(now, at, patch), m)
  })
})

// ---------- поиск и место ----------

const DAY = 86_400_000
const FIND_TAKES = ['-name', '-iname', '-type', '-size', '-mtime', '-maxdepth', '-user']

const findCommand: Command = {
  manual: {
    about: 'ищет файлы по имени, размеру или возрасту',
    flags: { '-name': 'имя по образцу, со звёздочкой в кавычках', '-iname': 'имя, большие и малые буквы не важны', '-type': 'f - файлы, d - папки', '-size': 'размер: +100M больше ста мегабайт', '-mtime': 'возраст в днях: +7 старше недели', '-maxdepth': 'как глубоко заходить', '-user': 'чьи файлы', '-delete': 'удалить всё, что нашлось' },
    takes: FIND_TAKES,
    args: ['где искать'],
  },
  run: (ctx) => {
    const { args, user } = ctx
    let { m } = ctx
    const roots: string[] = []
    const tests: [string, string][] = []
    for (let at = 0; at < args.length; at++) {
      const word = args[at]!
      if (FIND_TAKES.includes(word)) tests.push([word, args[++at] ?? ''])
      else if (word === '-delete') tests.push([word, ''])
      else if (word.startsWith('-')) return { err: `тренажёр: find здесь не знает ${word}. На настоящем сервере посмотри man find\n`, code: 1 }
      else roots.push(word)
    }
    const units: Record<string, number> = { c: 1, k: 1024, M: 1024 ** 2, G: 1024 ** 3 }
    const compare = (value: number, text: string) => (text.startsWith('+') ? value > Number(text.slice(1)) : text.startsWith('-') ? value < Number(text.slice(1)) : value === Number(text))
    const fits = (path: string, node: FsNode, depth: number) =>
      tests.every(([test, value]) => {
        if (test === '-name' || test === '-iname') return new RegExp(`^${value.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`, test === '-iname' ? 'i' : '').test(nameOf(path) || '/')
        if (test === '-type') return node.kind === (value === 'f' ? 'file' : value === 'd' ? 'dir' : 'link')
        if (test === '-size') {
          const [, sign = '', count = '0', unit = 'c'] = /^([+-]?)(\d+)([ckMG]?)$/.exec(value) ?? []
          return compare(Math.ceil(sizeOf(node) / units[unit || 'c']!), `${sign}${count}`)
        }
        if (test === '-mtime') return compare(Math.floor((m.now - node.mtime) / DAY), value)
        if (test === '-user') return node.owner === value
        return test !== '-maxdepth' || depth <= Number(value)
      })
    let out = ''
    let err = ''
    for (const root of roots.length > 0 ? roots : ['.']) {
      const found = find(m, root, user)
      if (isError(found)) {
        err += `find: ‘${root}’: ${FS_TEXT[found]}\n`
        continue
      }
      const closed: string[] = []
      for (const path of treeOf(m.disk, found.path).sort((a, b) => (a < b ? -1 : 1))) {
        if (closed.some((dir) => path.startsWith(`${dir}/`))) continue
        const node = m.disk[path]!
        const shown = root === '/' ? path : `${root.replace(/\/$/, '')}${path.slice(found.path === '/' ? 0 : found.path.length)}`
        if (node.kind === 'dir' && !allowed(m, user, node, 'r')) {
          closed.push(path)
          err += `find: ‘${shown}’: ${FS_TEXT.EACCES}\n`
        }
        const depth = path === found.path ? 0 : path.slice(found.path === '/' ? 0 : found.path.length).split('/').length - 1
        if (!fits(path, node, depth)) continue
        if (tests.some(([test]) => test === '-delete')) {
          const next = remove(m, path, user)
          if (isError(next)) err += `find: cannot delete ‘${shown}’: ${FS_TEXT[next]}\n`
          else m = next
        } else out += `${shown}\n`
      }
    }
    return { out, err, code: err ? 1 : 0, m }
  },
}

const du = command({ about: 'считает, сколько места занимают папки', flags: { '-s': 'только итог', '-h': 'размеры в понятных единицах', '-a': 'и файлы тоже', '--max-depth': 'как глубоко показывать', '-d': 'то же, что --max-depth' }, takes: ['--max-depth', '-d'], args: ['какую папку'] }, ({ m, user }, { has, get, rest }) => {
  let out = ''
  let err = ''
  const depth = has('-s') ? 0 : Number(get('--max-depth', '-d') ?? Infinity)
  const show = (size: number) => (has('-h') ? human(size) : String(Math.ceil(size / 1024)))
  for (const target of rest.length > 0 ? rest : ['.']) {
    const found = find(m, target, user)
    if (isError(found)) {
      err += `du: cannot access '${target}': ${FS_TEXT[found]}\n`
      continue
    }
    const walk = (path: string, shown: string, level: number): number => {
      const node = m.disk[path]!
      if (node.kind !== 'dir') return blocksOf(node)
      if (!allowed(m, user, node, 'r') || !allowed(m, user, node, 'x')) {
        err += `du: cannot read directory '${shown}': ${FS_TEXT.EACCES}\n`
        return blocksOf(node)
      }
      let sum = blocksOf(node)
      for (const name of childrenOf(m.disk, path)) {
        const at = join(path, name)
        const size = walk(at, `${shown === '/' ? '' : shown}/${name}`, level + 1)
        if (has('-a') && m.disk[at]!.kind !== 'dir' && level < depth) out += `${show(size)}\t${shown === '/' ? '' : shown}/${name}\n`
        sum += size
      }
      if (level <= depth) out += `${show(sum)}\t${shown}\n`
      return sum
    }
    const shown = target.length > 1 ? target.replace(/\/$/, '') : target
    if (found.node.kind === 'dir') walk(found.path, shown, 0)
    else out += `${show(blocksOf(found.node))}\t${shown}\n`
  }
  return { out, err, code: err ? 1 : 0 }
})

const df = command({ about: 'показывает, сколько места на дисках', flags: { '-h': 'размеры в понятных единицах', '-i': 'не место, а число файлов' }, args: ['какой раздел'] }, ({ m }, { has, rest }) => {
  if (has('-i')) {
    const used = 214_172 + Object.keys(m.disk).length
    return { out: table([['Filesystem', ' Inodes', 'IUsed', 'IFree', 'IUse%', 'Mounted on'], ['/dev/sda1', '2621440', String(used), String(2_621_440 - used), `${Math.ceil((used / 2_621_440) * 100)}%`, '/']], { right: [1, 2, 3, 4] }) }
  }
  const used = usedSpace(m)
  const free = freeSpace(m)
  const size = (value: number) => (has('-h') ? human(value) : String(Math.ceil(value / 1024)))
  const width = has('-h') ? 5 : 9
  const rows = [
    ['Filesystem', has('-h') ? 'Size' : '1K-blocks', 'Used', has('-h') ? 'Avail' : 'Available', 'Use%', 'Mounted on'],
    ['tmpfs', size(m.memTotal * 1024 * 102), size(1_126_400), size(m.memTotal * 1024 * 102 - 1_126_400), '1%', '/run'],
    ['/dev/sda1', size(m.diskSize), size(Math.min(used, m.diskSize)), size(free), `${free === 0 ? 100 : Math.min(99, Math.ceil((used / m.diskSize) * 100))}%`, '/'],
  ]
  // Спросили про папку - отвечает только тот раздел, на котором она лежит.
  return { out: (rest.length > 0 ? rows.filter(([name]) => name !== 'tmpfs') : rows).map(([name, all, taken, left, share, place]) => `${name!.padEnd(14)} ${all!.padStart(width)} ${taken!.padStart(width)} ${left!.padStart(width)} ${share!.padStart(4)} ${place}\n`).join('') }
})

const tar = command({ about: 'складывает папку в один файл и достаёт обратно', flags: { '-c': 'сложить', '-x': 'достать', '-t': 'посмотреть, что внутри', '-z': 'со сжатием gzip', '-f': 'имя архива', '-v': 'называть файлы по ходу', '-C': 'в какой папке работать' }, takes: ['-f', '-C'], args: ['что сложить'] }, (ctx, { has, get, rest }) => {
  const { m, user } = ctx
  const name = get('-f')
  if (!name) return say('tar', "Refusing to read archive contents from terminal (missing -f option?)\ntar: Error is not recoverable: exiting now", 2)
  const base = absolute(m, get('-C') ?? '.')
  if (has('-c')) {
    if (rest.length === 0) return say('tar', "Cowardly refusing to create an empty archive\nTry 'tar --help' or 'tar --usage' for more information.", 2)
    const lines: string[] = []
    const saved: Record<string, FsNode> = {}
    let weight = 0
    for (const item of rest) {
      const found = find(m, absolute(m, item, base), user)
      if (isError(found)) return say('tar', `${item}: Cannot stat: ${FS_TEXT[found]}\ntar: Exiting with failure status due to previous errors`, 2)
      for (const path of treeOf(m.disk, found.path)) {
        const inner = `${item.replace(/^\//, '').replace(/\/$/, '')}${path.slice(found.path.length)}`
        saved[inner] = m.disk[path]!
        weight += sizeOf(m.disk[path]!)
        lines.push(`${inner}${m.disk[path]!.kind === 'dir' ? '/' : ''}\n`)
      }
    }
    // Внутри учебного архива лежат сами записи: достать их можно, прочитать глазами нельзя.
    const next = writeFile(m, name, `\u001f‹архив tar›${JSON.stringify(saved)}`, user)
    if (isError(next)) return say('tar', `${name}: Cannot open: ${FS_TEXT[next]}\ntar: Error is not recoverable: exiting now`, 2)
    const at = absolute(m, name)
    const node = next.disk[at]
    return { m: node?.kind === 'file' ? { ...next, disk: { ...next.disk, [at]: { ...node, size: Math.max(200, Math.round(weight * (has('-z') ? 0.3 : 1.05))) } } } : next, out: has('-v') ? lines.join('') : '' }
  }
  const archive = readFile(m, name, user)
  if (isError(archive)) return say('tar', `${name}: Cannot open: ${FS_TEXT[archive]}\ntar: Error is not recoverable: exiting now`, 2)
  const at = archive.text.indexOf('{')
  if (!archive.text.startsWith('\u001f') || at < 0) return say('tar', 'This does not look like a tar archive\ntar: Exiting with failure status due to previous errors', 2)
  const saved = JSON.parse(archive.text.slice(at)) as Record<string, FsNode>
  const names = Object.keys(saved).map((path) => `${path}${saved[path]!.kind === 'dir' ? '/' : ''}\n`)
  if (has('-t')) return { out: names.join('') }
  let now = m
  for (const [path, node] of Object.entries(saved)) {
    const to = absolute(m, path, base)
    if (node.kind === 'dir' && exists(now, to)) continue
    const next = node.kind === 'dir' ? makeDir(now, to, user, node.mode) : node.kind === 'file' ? writeFile(now, to, node.text, user) : makeLink(now, node.to, to, user)
    if (isError(next)) return say('tar', `${path}: Cannot open: ${FS_TEXT[next]}\ntar: Exiting with failure status due to previous errors`, 2)
    now = patchNode(next, to, { mode: node.mode })
  }
  return { m: now, out: has('-v') ? names.join('') : '' }
})

const editor = (about: string): Command => ({
  manual: { about, args: ['какой файл'] },
  run: ({ m, args, user, name }) => {
    const target = args.find((word) => !word.startsWith('-'))
    if (name !== 'nano') return notHere('редактор здесь один, nano. На настоящем сервере из vim выходят так: Esc, потом :q! и Enter')
    if (!target) return notHere('укажи файл: nano имя-файла')
    const path = absolute(m, target)
    const file = readFile(m, path, user)
    const as = user === m.user ? undefined : user
    if (isError(file)) {
      if (file === 'EISDIR') return { err: `[ "${target}" is a directory ]\n`, code: 1 }
      const dir = find(m, parentOf(path), user)
      if (file === 'EACCES') return { err: `[ Error reading ${path}: ${FS_TEXT.EACCES} ]\n`, code: 1 }
      if (isError(dir)) return { err: `[ Directory '${parentOf(path)}' does not exist ]\n`, code: 1 }
      return { edit: { path, text: '', fresh: true, as, ...(!allowed(m, user, dir.node, 'w') && { locked: true as const }) } }
    }
    return { edit: { path, text: file.text, fresh: false, as, ...(!allowed(m, user, file, 'w') && { locked: true as const }) } }
  },
})

export const commands: Record<string, Command> = {
  ls,
  ll: { ...ls, manual: { ...ls.manual, about: 'то же, что ls -la' }, run: (ctx) => ls.run({ ...ctx, name: 'ls', args: ['-la', ...ctx.args] }) },
  pwd,
  cd,
  cat,
  stat,
  file,
  touch,
  mkdir,
  rmdir,
  rm,
  cp,
  mv,
  ln,
  chmod,
  chown,
  find: findCommand,
  du,
  df,
  tar,
  nano: editor('открывает файл в редакторе'),
  vim: editor('другой редактор, посложнее'),
  vi: editor('другой редактор, посложнее'),
}
