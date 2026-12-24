import { homeOf, textOf } from '@/core/shell/fs'
import type { Machine } from '@/core/shell/types'
import type { Repo } from './types'

/** Настройки git: файл ~/.gitconfig на диске и .git/config у хранилища. Разделы в скобках, под ними «имя = значение». */

/** user.name; branch.main.merge: средняя часть - имя ветки, в ней бывают точки. */
function split(key: string): { header: string; name: string } {
  const first = key.indexOf('.')
  const last = key.lastIndexOf('.')
  const section = key.slice(0, first)
  return { header: first === last ? `[${section}]` : `[${section} "${key.slice(first + 1, last)}"]`, name: key.slice(last + 1) }
}

const headerOf = (line: string) => /^\s*\[\s*([^\s"\]]+)\s*(?:"([^"]*)")?\s*\]/.exec(line)
const valueText = (text: string) => (text.includes('"') ? text.replace(/\\(.)|"/g, '$1') : text.replace(/\s*[#;].*$/, ''))
const quoted = (value: string) => (/^\s|\s$|[#;"\\]/.test(value) ? `"${value.replace(/["\\]/g, '\\$&')}"` : value)

/** Пары «ключ - значение» по порядку. Раздел и имя git не различает по регистру и печатает маленькими. */
export function parseConfig(text: string): [string, string][] {
  let section = ''
  return text.split('\n').flatMap((line): [string, string][] => {
    const header = headerOf(line)
    if (header) {
      section = `${header[1]!.toLowerCase()}.${header[2] === undefined ? '' : `${header[2]}.`}`
      return []
    }
    const [, name, value] = /^\s*([A-Za-z][\w-]*)\s*(?:=\s*(.*?))?\s*$/.exec(line) ?? []
    return name && section ? [[section + name.toLowerCase(), value === undefined ? 'true' : valueText(value)]] : []
  })
}

/** Поменять одну настройку, не трогая остальной файл. null - убрать, more - дописать ещё одно значение рядом. */
export function setConfig(text: string, key: string, value: string | null, more = false): string {
  const { header, name } = split(key)
  const lines = text === '' ? [] : text.replace(/\n$/, '').split('\n')
  const start = lines.findIndex((line) => line.trim().toLowerCase() === header.toLowerCase())
  const line = value === null ? [] : [`\t${name} = ${quoted(value)}`]
  if (start < 0) return value === null ? text : `${[...lines, header, ...line].join('\n')}\n`
  const next = lines.findIndex((item, at) => at > start && headerOf(item))
  const end = next < 0 ? lines.length : next
  const old = more ? -1 : lines.findIndex((item, at) => at > start && at < end && item.split('=')[0]!.trim().toLowerCase() === name.toLowerCase())
  if (old >= 0) lines.splice(old, 1, ...line)
  else lines.splice(end, 0, ...line)
  return lines.length > 0 ? `${lines.join('\n')}\n` : ''
}

/** Что лежит в .git/config: общее для всех хранилищ, адреса серверов, пары веток и свои настройки. */
export function configText(repo: Repo): string {
  const pairs: [string, string][] = [
    ...Object.entries(repo.remotes ?? {}).flatMap(([name, url]): [string, string][] => [
      [`remote.${name}.url`, url],
      [`remote.${name}.fetch`, `+refs/heads/*:refs/remotes/${name}/*`],
    ]),
    ...Object.entries(repo.upstream).flatMap(([branch, ref]): [string, string][] => [
      [`branch.${branch}.remote`, ref.slice(0, ref.indexOf('/'))],
      [`branch.${branch}.merge`, `refs/heads/${ref.slice(ref.indexOf('/') + 1)}`],
    ]),
    ...Object.entries(repo.config ?? {}),
  ]
  return pairs.reduce((text, [key, value]) => setConfig(text, key, value), '[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = true\n')
}

export const globalPath = (m: Machine, user: string) => `${homeOf(m, user)}/.gitconfig`
export const globalPairs = (m: Machine, user: string) => parseConfig(textOf(m, globalPath(m, user)))

/** Значение настройки: своя у хранилища важнее общей. */
export function setting(m: Machine, user: string, repo: Repo | null, key: string): string | undefined {
  const local = Object.entries(repo?.config ?? {}).findLast(([name]) => name.toLowerCase() === key)
  return local?.[1] ?? globalPairs(m, user).findLast(([name]) => name === key)?.[1]
}

/** Кем подписывать коммит. auto - почту git придумал сам из имени пользователя и машины. */
export function identity(m: Machine, user: string, repo: Repo): { who: string; auto: boolean } | { missing: string } {
  const name = setting(m, user, repo, 'user.name')
  const email = setting(m, user, repo, 'user.email')
  const address = email ?? `${user}@${m.host}.localdomain`
  return name ? { who: `${name} <${address}>`, auto: email === undefined } : { missing: address }
}

export const WHO_ARE_YOU = (address: string) => `Author identity unknown

*** Please tell me who you are.

Run

  git config --global user.email "you@example.com"
  git config --global user.name "Your Name"

to set your account's default identity.
Omit --global to set the identity only in this repository.

fatal: empty ident name (for <${address}>) not allowed
`

/** Почта не настроена, а имя есть: коммит пройдёт, но git предупредит. */
export const GUESSED_YOU = (who: string) => ` Committer: ${who}
Your name and email address were configured automatically based
on your username and hostname. Please check that they are accurate.
You can suppress this message by setting them explicitly:

    git config --global user.name "Your Name"
    git config --global user.email you@example.com

After doing this, you may fix the identity used for this commit with:

    git commit --amend --reset-author

`
