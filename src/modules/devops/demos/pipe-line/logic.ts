/** Труба из семи команд: что вытекает после каждой. Ответы те же, что у настоящих grep, awk, sort и uniq. */

/** Кусок access.log. Из настоящих колонок оставлены четыре: адрес, время, страница и код ответа. */
export const LOG: readonly string[] = [
  '203.0.113.7 10:14:02 /api/products 502',
  '198.51.100.23 10:14:03 / 200',
  '198.51.100.9 10:14:05 /api/products 502',
  '203.0.113.7 10:14:08 /api/products 502',
  '198.51.100.23 10:14:11 /shop.js 200',
  '203.0.113.51 10:14:12 /api/orders 502',
  '198.51.100.9 10:14:15 /api/products 502',
  '203.0.113.7 10:14:19 /api/orders 502',
  '203.0.113.140 10:14:21 / 200',
  '203.0.113.7 10:14:26 /api/products 502',
  '198.51.100.77 10:14:30 /api/products 502',
  '203.0.113.51 10:14:37 / 200',
]

export interface Row {
  /** Номер строки журнала, из которой она выросла: по нему картинка двигает строку, а не рисует заново. */
  key: number
  text: string
}

export type StageId = 'cat' | 'grep' | 'awk' | 'sort' | 'uniq' | 'top' | 'head'

interface Stage {
  id: StageId
  command: string
  run: (rows: Row[]) => Row[]
}

const numberOf = (text: string) => parseInt(text, 10) || 0

export const STAGES: readonly Stage[] = [
  { id: 'cat', command: 'cat access.log', run: (rows) => rows },
  { id: 'grep', command: 'grep 502', run: (rows) => rows.filter(({ text }) => text.includes('502')) },
  { id: 'awk', command: "awk '{print $1}'", run: (rows) => rows.map(({ key, text }) => ({ key, text: text.split(' ')[0] ?? '' })) },
  { id: 'sort', command: 'sort', run: (rows) => [...rows].sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0)) },
  { id: 'uniq', command: 'uniq -c', run: squeeze },
  // Числа по убыванию; при равных числах sort -r переворачивает и сравнение самих строк.
  { id: 'top', command: 'sort -nr', run: (rows) => [...rows].sort((a, b) => numberOf(b.text) - numberOf(a.text) || (a.text < b.text ? 1 : -1)) },
  { id: 'head', command: 'head -2', run: (rows) => rows.slice(0, 2) },
]

/** uniq -c: сжимает только соседние повторы, число выравнивает по правому краю в семь знаков. */
function squeeze(rows: Row[]): Row[] {
  const groups: { key: number; text: string; count: number }[] = []
  for (const { key, text } of rows) {
    const last = groups.at(-1)
    if (last?.text === text) last.count++
    else groups.push({ key, text, count: 1 })
  }
  return groups.map(({ key, text, count }) => ({ key, text: `${String(count).padStart(7)} ${text}` }))
}

/** Команды, которые сейчас в трубе. noSort - первый sort выдернули. */
export const connected = (count: number, noSort: boolean): readonly Stage[] => STAGES.slice(0, count).filter(({ id }) => !(noSort && id === 'sort'))

export const flow = (count: number, noSort: boolean): Row[] => connected(count, noSort).reduce<Row[]>((rows, stage) => stage.run(rows), LOG.map((text, key) => ({ key, text })))

export const commandLine = (count: number, noSort: boolean) => connected(count, noSort).map(({ command }) => command).join(' | ')

const SAID: Record<StageId, string> = {
  cat: 'Журнал целиком. Здесь двенадцать строк, в настоящем их миллион. Кому доставалась ошибка 502? Подключи следующую команду.',
  grep: '`grep` пропустил только строки, где есть 502. Остальные четыре дальше не поедут, и читать их не придётся.',
  awk: '`awk` оставил от каждой строки первую колонку. Теперь по трубе едут одни адреса: кто получил ошибку, тот и в списке.',
  sort: '`sort` поставил одинаковые адреса рядом. Ни одна строка не пропала, поменялся порядок.',
  uniq: '`uniq -c` сжал соседние повторы в одну строку и написал слева, сколько их было. Это уже ответ на вопрос.',
  top: '`sort -nr` поднял большие числа наверх: `-n` сравнивает как числа, `-r` ставит от большего к меньшему.',
  head: 'Остались двое, кому доставалось чаще всех. Вся цепочка — одна строка. Завтра её можно повторить на свежем журнале.',
}

/** То же место, но первый sort выдернули. */
const BROKEN: Partial<Record<StageId, string>> = {
  uniq: 'Один и тот же адрес стоит в трёх строках. `uniq` сравнивает строку только с предыдущей, а одинаковые адреса едут вразнобой.',
  top: 'Сверху двойка, хотя ошибок у этого адреса четыре. Ещё две лежат ниже отдельными строками, и `sort -nr` их уже не сложит.',
  head: 'В ответе дважды один и тот же адрес, а второй пострадавший пропал. Ошибки на экране нет, просто числа неверные.',
}

export function said(count: number, noSort: boolean): string {
  const { id } = STAGES[count - 1]!
  return (noSort && BROKEN[id]) || SAID[id]
}
