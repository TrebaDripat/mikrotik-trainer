/** Как печатают настоящие программы: рамки, черта pytest, падение Python. Из этого собраны строки журналов. */

/** Номер правки: он же имя образа. */
export const COMMIT = '4f2a9c1d0b7e6a5f8c3d2e1b0a9f8e7d6c5b4a39'
/** Место, куда робот кладёт код. У GitHub и GitLab папки разные, журнал подставит нужную. */
export const WORK_DIR = '{папка с кодом}'

/** Черта pytest на 80 знаков, слева на знак короче, если ровно не делится. */
export function bar(title: string, sign: '=' | '_' = '='): string {
  const side = sign.repeat(Math.floor((80 - title.length - 2) / 2))
  const line = `${side} ${title} ${side}`
  return line.length < 80 ? line + sign : line
}

/** Таблица trivy: заголовки по середине, строки по левому краю. */
export function boxTable(head: string[], rows: string[][]): string[] {
  const width = head.map((title, at) => Math.max(title.length, ...rows.map((row) => row[at]!.length)) + 2)
  const rule = (left: string, middle: string, right: string) => left + width.map((size) => '─'.repeat(size)).join(middle) + right
  const center = (text: string, size: number) => text.padStart(Math.floor((size - text.length) / 2) + text.length).padEnd(size)
  return [
    rule('┌', '┬', '┐'),
    `│${head.map((title, at) => center(title, width[at]!)).join('│')}│`,
    rule('├', '┼', '┤'),
    ...rows.map((row) => `│${row.map((cell, at) => ` ${cell}`.padEnd(width[at]!)).join('│')}│`),
    rule('└', '┴', '┘'),
  ]
}

/** Скрипт выкатки у магазина свой, поэтому говорит по-русски. Падение внутри - уже слова Python. */
export const crash = (place: 'staging' | 'production') => [
  `${place}: ставлю новый образ, жду ответа от /api/health`,
  `${place}: ответа нет, вот журнал контейнера api`,
  'Traceback (most recent call last):',
  '  File "/app/app.py", line 9, in <module>',
  '    DELIVERY_URL = os.environ["DELIVERY_URL"]',
  "KeyError: 'DELIVERY_URL'",
]
