/**
 * Журнал конвейера и маска. Робот ищет в каждой строке точное значение секрета и ставит на его место звёздочки.
 * О том, что строку перевернули, разрезали или завернули в base64, он не догадывается.
 */
export const STARS = '***'
export const mask = (line: string, secret: string): string => line.replaceAll(secret, STARS)

/** Секреты выдуманные. Второй - целый JSON: маска помнит его одним куском. */
const PASSWORD = 'sklad-kruzhek-77'
const CONFIG = '{"user":"robot","password":"polka-s-chashkami"}'

const reversed = (text: string) => [...text].reverse().join('')

export type WayId = 'inside' | 'backwards' | 'parts' | 'base64' | 'json'

export interface Way {
  id: WayId
  title: string
  /** Как секрет зовут в настройках и что в нём: ровно эту строку ищет маска. */
  name: string
  secret: string
  /** Команда в шаге конвейера. */
  command: string
  /** Что программа напечатала на самом деле, до маски. */
  printed: string[]
  why: string
}

const registry = { name: 'REGISTRY_PASSWORD', secret: PASSWORD }

export const WAYS: readonly Way[] = [
  {
    ...registry,
    id: 'inside',
    title: 'Внутри адреса',
    command: 'echo "https://robot:$REGISTRY_PASSWORD@registry.shop.example"',
    printed: [`https://robot:${PASSWORD}@registry.shop.example`],
    why: 'Маска ищет точную строку, в том числе посреди другой. Здесь она справилась: от случайной печати она защищает.',
  },
  {
    ...registry,
    id: 'backwards',
    title: 'Задом наперёд',
    command: 'echo "$REGISTRY_PASSWORD" | rev',
    printed: [reversed(PASSWORD)],
    why: 'Маска ищет секрет буква в букву, а здесь те же буквы в другом порядке. Для неё это чужая строка.',
  },
  {
    ...registry,
    id: 'parts',
    title: 'Двумя кусками',
    command: 'echo "${REGISTRY_PASSWORD:0:8}"; echo "${REGISTRY_PASSWORD:8}"',
    printed: [PASSWORD.slice(0, 8), PASSWORD.slice(8)],
    why: 'Ни один кусок не равен секрету целиком, поэтому маска пропустила оба.',
  },
  {
    ...registry,
    id: 'base64',
    title: 'Дважды в base64',
    command: 'echo "$REGISTRY_PASSWORD" | base64 | base64',
    // echo и сам base64 заканчивают ответ переводом строки, он тоже попадает внутрь.
    printed: [btoa(`${btoa(`${PASSWORD}\n`)}\n`)],
    why: 'base64 — это запись другими знаками, а не шифр: обратно её разворачивает одна команда. Один слой некоторые маски узнают, два уже нет.',
  },
  {
    id: 'json',
    title: 'Поле из JSON',
    name: 'DEPLOY_CONFIG',
    secret: CONFIG,
    command: 'echo "$DEPLOY_CONFIG" | jq -r .password',
    printed: ['polka-s-chashkami'],
    why: 'Здесь никто не хитрил. Секретом был целый JSON, маска помнит его одним куском, а программа напечатала одно поле. Поэтому каждый пароль кладут отдельным секретом.',
  },
]

/** Что останется в журнале и увидит любой, кому он открыт. */
export const journal = (way: Way): string[] => way.printed.map((line) => mask(line, way.secret))

/** Чужой видит только журнал и пробует вернуть секрет из него. command: null - напечатано как есть, делать ничего не надо. */
export function peek(way: Way): { command: string | null; gets: string } | null {
  const lines = journal(way)
  const [first = ''] = lines
  switch (way.id) {
    case 'inside':
      return null
    case 'backwards':
      return { command: `echo '${first}' | rev`, gets: reversed(first) }
    case 'parts':
      return { command: `echo ${lines.map((line) => `'${line}'`).join('')}`, gets: lines.join('') }
    case 'base64':
      return { command: `echo '${first}' | base64 -d | base64 -d`, gets: atob(atob(first)).trim() }
    case 'json':
      return { command: null, gets: first }
  }
}
