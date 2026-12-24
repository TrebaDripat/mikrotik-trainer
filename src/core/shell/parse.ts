import type { Op, Token, Word } from '@/shared/bench/tokens'

/** Одна программа конвейера: слова и стрелки. */
export interface Stage {
  words: Word[]
  redirects: { op: Op['text']; target: Word | null }[]
}
export interface Pipeline {
  stages: Stage[]
  when: '&&' | '||' | ';'
  /** Строка кончилась знаком «&»: ждать её не надо. */
  background: boolean
  /** Как набрано: так bash называет фоновую задачу. */
  text: string
}

/** Разложить слова и знаки на конвейеры. bad - знак, на котором оболочка споткнулась. */
export function parse(tokens: Token[]): Pipeline[] | { bad: string } {
  const lines: Pipeline[] = []
  let when: Pipeline['when'] = ';'
  let stages: Stage[] = []
  let stage: Stage = { words: [], redirects: [] }
  let typed: string[] = []
  const endStage = () => {
    if (stage.words.length === 0 && stage.redirects.length === 0) return false
    stages.push(stage)
    stage = { words: [], redirects: [] }
    return true
  }
  const endLine = (background: boolean) => {
    lines.push({ stages, when, background, text: typed.join(' ') })
    stages = []
    typed = []
  }
  for (let at = 0; at < tokens.length; at++) {
    const token = tokens[at]!
    if (token.kind === 'word') {
      stage.words.push(token)
      typed.push(token.raw)
      continue
    }
    const { text } = token
    if (text === '&&' || text === '||' || text === ';' || text === '&') {
      if (!endStage()) return { bad: text }
      endLine(text === '&')
      when = text === '&' ? ';' : text
      continue
    }
    typed.push(text)
    if (text === '2>&1') stage.redirects.push({ op: text, target: null })
    else if (text === '|') {
      if (!endStage()) return { bad: '|' }
    } else {
      const target = tokens[++at]
      if (target?.kind !== 'word') return { bad: target?.text ?? 'newline' }
      stage.redirects.push({ op: text, target })
      typed.push(target.raw)
    }
  }
  if (endStage()) endLine(false)
  else if (stages.length > 0 || when === '&&' || when === '||') return { bad: 'newline' }
  return lines
}
