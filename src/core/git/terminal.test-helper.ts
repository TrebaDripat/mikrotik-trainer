import { expect } from 'vitest'
import { runLine, saveText, type Machine } from '@/core/shell'
import { plain } from '@/shared/bench/ansi'
import { graphOf } from './graph'
import { subjectOf } from './history'

/** Терминал для тестов: набирает строки, пишет файлы и заменяет имена коммитов на их темы - {Скидка} и {{Скидка}} вместо короткого и полного. */
export function terminal(start: Machine, folder: string) {
  let m = start
  const masked = (text: string) => {
    let out = plain(text).replace(/[A-Z][a-z]{2} [A-Z][a-z]{2} \d+ \d\d:\d\d:\d\d 2027 \+0000/g, '{дата}').replace(/2027-\d\d-\d\d \d\d:\d\d:\d\d \+0000/g, '{дата}')
    for (const { id, message } of Object.values({ ...m.forge?.commits, ...m.repos[folder]?.commits })) out = out.replaceAll(id, `{{${subjectOf(message)}}}`).replaceAll(id.slice(0, 7), `{${subjectOf(message)}}`)
    return out
  }
  return {
    get m() {
      return m
    },
    set m(next: Machine) {
      m = next
    },
    get repo() {
      return m.repos[folder]!
    },
    /** Набрать строку. С ожидаемым ответом сверяет его целиком и код выхода. */
    type(line: string, answer?: string, code = 0) {
      const result = runLine(m, line)
      m = result.state
      if (answer !== undefined) expect({ line, out: masked(result.out), code: result.code }).toEqual({ line, out: answer, code })
      return masked(result.out)
    },
    write(path: string, text: string) {
      const saved = saveText(m, `${folder}/${path}`, text)
      m = saved.state
      return masked(saved.out)
    },
    /** Темы коммитов ветки, новые впереди: идём по первым родителям. */
    line(branch: string) {
      const list: string[] = []
      for (let id: string | undefined = m.repos[folder]!.branches[branch]; id; id = m.repos[folder]!.commits[id]!.parents[0]) list.push(subjectOf(m.repos[folder]!.commits[id]!.message))
      return list
    },
    /** Картинка словами: «дорожка тема [метки]», потерянные в скобках. */
    picture: () => graphOf(m.repos[folder]!).map(({ lane, message, labels, lost }) => `${lane} ${lost ? `(${message})` : message}${labels.length > 0 ? ` [${labels.map(({ text, current }) => `${current ? '*' : ''}${text}`).join(', ')}]` : ''}`),
  }
}
