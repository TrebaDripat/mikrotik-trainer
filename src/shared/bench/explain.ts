import { tokenize } from './tokens'
import type { Manual } from './types'

/** Кусок строки и что он значит. Без means - слово говорит само за себя. */
export interface Explained {
  text: string
  means?: string
}

const OPERATORS: Record<string, string> = {
  '|': 'отдать ответ следующей команде',
  '||': 'если не вышло, то сделать это',
  '&&': 'если вышло, то сделать это',
  ';': 'потом, в любом случае',
  '&': 'оставить работать в фоне',
  '>': 'записать ответ в файл, старое сотрётся',
  '>>': 'дописать ответ в конец файла',
  '<': 'взять ввод из файла',
  '2>': 'ошибки в файл',
  '2>>': 'ошибки в конец файла',
  '&>': 'и ответ, и ошибки в файл',
  '2>&1': 'ошибки туда же, куда ответ',
}

/** Путь вместо имени команды: ./deploy.sh, /srv/backup.sh. */
const FILE: Manual = { about: 'запустить этот файл', args: ['что ему передать'] }
/** Стоят перед настоящей командой, а не вместо неё. */
const PREFIXES = ['sudo', 'nohup', 'xargs', 'time', 'watch']

/** Слитные короткие ключи (-tulpn) раскладываются по буквам, если каждая известна. */
function flagsOf(word: string, flags: Record<string, string>): Explained[] {
  const [name = word] = word.split('=')
  if (flags[name]) return [{ text: word, means: flags[name] }]
  if (/^-[a-zA-Z]{2,}$/.test(word)) {
    const letters = [...word.slice(1)].map((letter) => ({ text: `-${letter}`, means: flags[`-${letter}`] }))
    if (letters.every((letter) => letter.means)) return letters
  }
  return [{ text: word }]
}

/** Справка по подкоманде: ключи внешней команды действуют и внутри. */
const inside = (outer: Manual, inner: Manual): Manual => ({
  ...inner,
  flags: { ...outer.flags, ...inner.flags },
  takes: [...(outer.takes ?? []), ...(inner.takes ?? [])],
})

/** «Разбор команды»: что значит каждое слово строки. Незнакомая команда - пустой список. */
export function explainLine(line: string, manuals: Record<string, Manual>): Explained[] {
  const { tokens } = tokenize(line)
  const parts: Explained[] = []
  let manual: Manual | null = null
  let known = false
  let place = 0
  let expects: string | null = null
  let start = true

  for (const token of tokens) {
    if (token.kind === 'op') {
      parts.push({ text: token.text, means: OPERATORS[token.text] })
      // После стрелки стоит файл, после остальных знаков - новая команда.
      if (!/[<>]/.test(token.text) || token.text === '2>&1') start = token.text !== '2>&1'
      else expects = 'файл'
      continue
    }
    const { raw } = token
    if (expects) {
      parts.push({ text: raw, means: expects === 'файл' ? undefined : expects })
      expects = null
    } else if (start && /^[A-Za-z_]\w*=/.test(raw)) parts.push({ text: raw, means: 'переменная' })
    else if (start) {
      manual = manuals[raw] ?? (/^(\.{0,2}|~)\//.test(raw) ? FILE : null)
      known ||= manual !== null
      parts.push({ text: raw, means: manual?.about })
      place = 0
      start = PREFIXES.includes(raw)
    } else if (raw.startsWith('-') && raw.length > 1) {
      parts.push(...flagsOf(raw, manual?.flags ?? {}))
      if (manual?.takes?.includes(raw)) expects = 'значение этого ключа'
    } else if (manual?.sub?.[raw] && place === 0) {
      manual = inside(manual, manual.sub[raw])
      parts.push({ text: raw, means: manual.about })
    } else {
      const args = manual?.args ?? []
      parts.push({ text: raw, means: args[Math.min(place, args.length - 1)] })
      place++
    }
  }
  return known ? parts : []
}
