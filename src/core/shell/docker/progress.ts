import { blue, cyan, green, red } from '@/shared/bench/ansi'
import { spread, WIDTH } from './text'

/** Полоски хода работы: шаги сборки и строки Compose. */

/** Шаг сборки. */
export interface Vertex {
  name: string
  seconds: number
  cached?: boolean
  failed?: boolean
  /** Подробности под шагом: текст и секунды. */
  notes?: [string, number][]
  /** Что печатали команды шага: видно при ошибке и в подробном виде. */
  log?: string[]
}

const time = (seconds: number) => `${seconds.toFixed(1)}s`

/** plain - вид без перерисовки: так сборка выглядит в конвейере и с --progress=plain. */
export function paintBuild(steps: Vertex[], plain: boolean): string {
  const failed = steps.find((step) => step.failed)
  const errors = failed ? `------\n > ${failed.name}:\n${(failed.log ?? []).map((line, index) => `${(0.3 + index * 0.2).toFixed(3)} ${line}\n`).join('')}------\n` : ''
  if (plain) {
    const blocks = steps.map((step, index) => {
      const mark = `#${index + 1}`
      const lines = [`${mark} ${step.name}`, ...(step.notes ?? []).map(([text]) => `${mark} ${text} done`), ...(step.cached ? [] : (step.log ?? []).map((line, at) => `${mark} ${(0.3 + at * 0.2).toFixed(3)} ${line}`)), step.failed ? `${mark} ERROR` : step.cached ? `${mark} CACHED` : `${mark} DONE ${time(step.seconds)}`]
      return `${lines.join('\n')}\n`
    })
    return `${blocks.join('\n')}${errors}`
  }
  const total = steps.reduce((sum, step) => sum + step.seconds, 0) + 0.1
  const done = steps.length - (failed ? 1 : 0)
  const line = (text: string, seconds: number, paint: (text: string) => string) => `${paint(spread(text.slice(0, WIDTH - 7), time(seconds)))}\n`
  const body = steps.map((step) => {
    const paint = step.failed ? red : blue
    return line(` => ${step.failed ? 'ERROR ' : step.cached ? 'CACHED ' : ''}${step.name}`, step.seconds, paint) + (step.notes ?? []).map(([text, seconds]) => line(` => => ${text}`, seconds, blue)).join('')
  })
  return `${spread(`[+] Building ${time(total)} (${done}/${steps.length}) FINISHED`, 'docker:default')}\n${body.join('')}${errors}`
}

/** Строка Compose: что за вещь, как зовут, что с ней сделали. */
export interface Row {
  kind: 'Network' | 'Volume' | 'Container' | 'Image'
  name: string
  status: string
  seconds: number
  bad?: true
}

export function paintRows(verb: string, rows: Row[], tty: boolean): string {
  if (rows.length === 0) return ''
  // Не на экране Compose пишет просто события, по одному на строку.
  if (!tty) return rows.map((row) => ` ${row.kind} ${row.name} ${row.status} \n`).join('')
  const width = Math.max(...rows.map((row) => row.kind.length + row.name.length + 1))
  const good = rows.filter((row) => !row.bad).length
  return `[+] ${verb} ${good}/${rows.length}\n${rows.map((row) => {
    const left = ` ${row.bad ? '✘' : '✔'} ${`${row.kind} ${row.name}`.padEnd(width)} ${row.status}`
    const gap = spread(left, time(row.seconds)).slice(left.length)
    const paint = row.bad ? red : green
    return ` ${paint(row.bad ? '✘' : '✔')} ${`${row.kind} ${row.name}`.padEnd(width)} ${paint(row.status)}${cyan(gap)}\n`
  }).join('')}`
}
