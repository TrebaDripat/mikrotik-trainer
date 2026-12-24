import type { Opts } from '../args'
import { freeSpace } from '../fs'
import type { Ctx, Machine, Result } from '../types'
import { fill, isBroken } from './template'
import { remoteImage } from './library'
import { dockerOf, findImage, fullRef, longRef, putImage, refuse, save, splitRef, weigh } from './state'
import { ago, columns, cutTo, metric, short, spread } from './text'
import type { Image } from './types'

/** Образы: скачать, посмотреть, переименовать, удалить. */

const packedOf = (image: Image) => image.layers.reduce((sum, layer) => sum + layer.packed, 0)
/** На диске образ лежит дважды: сжатым, как в реестре, и распакованным. */
const diskOf = (image: Image) => image.layers.reduce((sum, layer) => sum + layer.size + layer.packed, 0)
const inUse = (m: Machine, image: Image) => dockerOf(m).containers.filter((item) => item.imageId === image.id)

type Pulled = { m: Machine; text: string; fresh: boolean } | { m: null; error?: string; note?: string }

/** Скачать образ. text - то, что при этом печатает docker pull, без последней строки. */
export function pull(m: Machine, ref: string): Pulled {
  const image = remoteImage(ref)
  if (typeof image === 'string') return { m: null, error: image }
  if ('note' in image) return { m: null, note: image.note }
  const [, tag] = splitRef(ref)
  const path = longRef(ref).replace(/^[^/]+\//, '').replace(/:[^/:]+$/, '')
  const head = `${tag}: Pulling from ${path}\n`
  const tail = (status: string) => `Digest: sha256:${image.id}\nStatus: ${status} for ${fullRef(ref)}\n`
  if (findImage(m, ref)?.id === image.id) return { m, text: head + tail('Image is up to date'), fresh: false }
  const have = new Set(dockerOf(m).images.flatMap((item) => item.layers.map((layer) => layer.id)))
  const layers = image.layers.filter((layer) => layer.size > 0)
  const missing = layers.filter((layer) => !have.has(layer.id))
  if (missing.reduce((sum, layer) => sum + layer.size + layer.packed, 0) > freeSpace(m)) return { m: null, error: 'failed to copy: failed to send write: write /var/lib/containerd/io.containerd.content.v1.content/ingest/data: no space left on device' }
  const seconds = 1.2 + missing.reduce((sum, layer) => sum + layer.packed, 0) / 28e6
  const lines = layers.map((layer) => `${short(layer.id)}: ${have.has(layer.id) ? 'Already exists' : 'Pull complete'}\n`).join('')
  return { m: putImage({ ...m, now: m.now + Math.round(seconds * 1000) }, image), text: head + lines + tail('Downloaded newer image'), fresh: true }
}

export function pullCommand({ m }: Ctx, opts: Opts): Result {
  const [ref = ''] = opts.rest
  const got = pull(m, ref)
  if (!got.m) return got.note ? { err: `тренажёр: ${got.note}\n`, code: 1 } : refuse(got.error ?? '')
  const start = /:[^/]+$/.test(ref) ? '' : 'Using default tag: latest\n'
  return { m: got.m, out: opts.has('-q') ? `${longRef(ref)}\n` : `${start}${got.text}${longRef(ref)}\n` }
}

// ---------- список ----------

interface Row {
  name: string
  image: Image
}
const rowsOf = (m: Machine, filter: string | undefined, all: boolean): Row[] => {
  const named = dockerOf(m).images.flatMap((image) => image.tags.map((name) => ({ name, image })))
  const nameless = all ? dockerOf(m).images.filter((image) => image.tags.length === 0).map((image) => ({ name: '<untagged>', image })) : []
  const fits = ({ name }: Row) => !filter || name === fullRef(filter) || (!/:[^/]+$/.test(filter) && splitRef(name)[0] === splitRef(filter)[0])
  return [...named.sort((a, b) => (a.name < b.name ? -1 : 1)), ...nameless].filter(fits)
}

export function imagesCommand({ m, tty }: Ctx, opts: Opts): Result {
  const rows = rowsOf(m, opts.rest[0], opts.has('-a', '--all'))
  if (opts.has('-q')) return { out: [...new Set(rows.map((row) => `${short(row.image.id)}\n`))].join('') }
  const format = opts.get('--format')
  if (format !== undefined && format !== 'table') {
    const text = fill(format.replace(/^table /, ''), rows.map(({ name, image }) => ({ Repository: name.startsWith('<') ? '<none>' : splitRef(name)[0], Tag: name.startsWith('<') ? '<none>' : splitRef(name)[1], ID: short(image.id), CreatedSince: ago(m.now - image.created), Size: metric(diskOf(image)) })))
    return isBroken(text) ? { err: `${text.broken}\n`, code: 1 } : { out: text }
  }
  // Старая таблица, которую показывают почти все учебники, теперь прячется за --format table.
  if (format === 'table' || opts.has('--no-trunc') || opts.has('--digests')) {
    const digests = opts.has('--digests')
    const id = (image: Image) => (opts.has('--no-trunc') ? `sha256:${image.id}` : short(image.id))
    return { out: columns([['REPOSITORY', 'TAG', ...(digests ? ['DIGEST'] : []), 'IMAGE ID', 'CREATED', 'SIZE'], ...rows.map(({ name, image }) => [...(name.startsWith('<') ? ['<none>', '<none>'] : splitRef(name)), ...(digests ? [`sha256:${image.id}`] : []), id(image), ago(m.now - image.created), metric(diskOf(image))])]) }
  }
  const width = Math.max(5, ...rows.map((row) => row.name.length))
  const line = (cells: string[]) => `${cells[0]!.padEnd(width)}   ${cells[1]!.padEnd(12)}   ${cells[2]!.padStart(10)}   ${cells[3]!.padStart(12)}   ${cells[4]}`.trimEnd()
  const body = rows.map(({ name, image }) => `${line([name, short(image.id), metric(diskOf(image)), metric(packedOf(image)), inUse(m, image).length > 0 ? ' U' : ''])}\n`).join('')
  const head = `${line(['IMAGE', 'ID', 'DISK USAGE', 'CONTENT SIZE', 'EXTRA'])}\n`
  return { out: `${tty ? `${spread('', 'i Info →   U  In Use')}\n` : ''}${head}${body}` }
}

export function historyCommand({ m }: Ctx, opts: Opts): Result {
  const image = findImage(m, opts.rest[0] ?? '')
  if (!image) return refuse(`No such image: ${fullRef(opts.rest[0] ?? '')}`)
  const cut = (text: string) => (opts.has('--no-trunc') ? text : cutTo(text, 45))
  const rows = [...image.layers].reverse().map((layer, index) => [index === 0 ? short(image.id) : '<missing>', ago(m.now - layer.created), cut(layer.step), metric(layer.size), 'buildkit.dockerfile.v0'])
  return { out: columns([['IMAGE', 'CREATED', 'CREATED BY', 'SIZE', 'COMMENT'], ...rows]) }
}

// ---------- имена и удаление ----------

export function tagCommand({ m }: Ctx, opts: Opts): Result {
  const [from = '', to = ''] = opts.rest
  const image = findImage(m, from)
  if (!image) return refuse(`No such image: ${fullRef(from)}`)
  if (!/^[a-z0-9][\w./:-]*$/.test(to)) return { err: `Error parsing reference: "${to}" is not a valid repository/tag: invalid reference format\n`, code: 1 }
  return { m: putImage(m, { ...image, tags: [fullRef(to)] }) }
}

export function rmiCommand({ m }: Ctx, opts: Opts): Result {
  let now = m
  let out = ''
  let err = ''
  for (const ref of opts.rest) {
    const image = findImage(now, ref)
    if (!image) {
      err += `Error response from daemon: No such image: ${/^[0-9a-f]+$/.test(ref) ? ref : fullRef(ref)}\n`
      continue
    }
    const byName = image.tags.includes(fullRef(ref))
    if (!byName && image.tags.length > 1 && !opts.has('-f')) {
      err += `Error response from daemon: conflict: unable to delete ${ref} (must be forced) - image is referenced in multiple repositories\n`
      continue
    }
    const gone = byName ? [fullRef(ref)] : image.tags
    const left = image.tags.filter((tag) => !gone.includes(tag))
    const [user] = inUse(now, image)
    if (left.length === 0 && user && (user.state === 'running' || !opts.has('-f'))) {
      err += `Error response from daemon: conflict: unable to delete ${ref} (${user.state === 'running' ? 'cannot' : 'must'} be forced) - container ${short(user.id)} is using its referenced image ${short(image.id)}\n`
      continue
    }
    out += gone.map((tag) => `Untagged: ${tag}\n`).join('')
    const { images } = dockerOf(now)
    if (left.length > 0 || user) now = save(now, { images: images.map((item) => (item.id === image.id ? { ...item, tags: left } : item)) })
    else {
      now = save(now, { images: images.filter((item) => item.id !== image.id) })
      out += `Deleted: sha256:${image.id}\n`
    }
  }
  return { m: now, out, err, code: err ? 1 : 0 }
}

/** Убрать лишние образы: безымянные, а с all - все, из которых нет ни одного контейнера. */
export function pruneImages(m: Machine, all: boolean): { m: Machine; text: string; bytes: number } {
  const { images } = dockerOf(m)
  const gone = images.filter((image) => inUse(m, image).length === 0 && (all || image.tags.length === 0))
  if (gone.length === 0) return { m, text: '', bytes: 0 }
  const left = images.filter((image) => !gone.includes(image))
  return { m: save(m, { images: left }), text: `Deleted Images:\n${gone.map((image) => `${image.tags.map((tag) => `untagged: ${tag}\n`).join('')}deleted: sha256:${image.id}\n`).join('')}\n`, bytes: weigh(images) - weigh(left) }
}

export const pushCommand = ({ m }: Ctx, opts: Opts): Result => {
  const [ref = ''] = opts.rest
  return findImage(m, ref) ? { err: `тренажёр: отправить образ отсюда некуда. На работе после входа в реестр эта же команда положила бы ${longRef(ref)} на склад, откуда его заберут другие серверы\n`, code: 1 } : { err: `An image does not exist locally with the tag: ${splitRef(ref)[0]}\n`, code: 1 }
}
