import { ME } from '@/core/git'
import { hunks } from '@/core/git/patch'
import type { Commit, Files, Repo } from '@/core/git/types'
import type { FileKind } from './view'

/** Что поменял коммит: файлы и строки, как в git show, только без служебных строк. */
export interface Line {
  sign: '+' | '-' | ' '
  text: string
}
export interface Change {
  path: string
  kind: FileKind
  lines: Line[]
}

/** Строки сравнивает сам движок: карточка и git show никогда не разойдутся. */
export const lineDiff = (before = '', after = ''): Line[] =>
  hunks(before, after)
    .split('\n')
    .filter((line) => /^[ +-]/.test(line))
    .map((line) => ({ sign: line[0] as Line['sign'], text: line.slice(1) }))

/** «Илья <ilya@shop.example>» - Илья, а своя подпись - Ты. */
export const nameOf = (author: string) => (author === ME ? 'Ты' : author.replace(/ <.*$/, ''))

/** Рядом с правкой хватает одной строки вокруг: по ней видно место. */
const near = (lines: Line[]) => lines.filter((_, index) => lines.slice(Math.max(0, index - 1), index + 2).some(({ sign }) => sign !== ' '))

export function changesBetween(before: Files, after: Files): Change[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((path) => before[path] !== after[path])
    .sort()
    .map((path) => ({ path, kind: before[path] === undefined ? 'new' : after[path] === undefined ? 'deleted' : 'modified', lines: near(lineDiff(before[path], after[path])) }))
}

export const changesOf = (repo: Repo, commit: Commit): Change[] => changesBetween(repo.commits[commit.parents[0] ?? '']?.files ?? {}, commit.files)

const DAY = 86_400_000
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

/** «Вчера в 14:20»: когда сделан коммит, по часам ноутбука. */
export function whenText(at: number, now: number): string {
  const date = new Date(at)
  const time = `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`
  const days = Math.floor(now / DAY) - Math.floor(at / DAY)
  return days === 0 ? `сегодня в ${time}` : days === 1 ? `вчера в ${time}` : `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} в ${time}`
}
