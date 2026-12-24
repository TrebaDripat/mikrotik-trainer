import { describe, expect, it } from 'vitest'
import { COMMAND, fileOf, JOB, textOf, type System } from './files'
import { enabled, move, START_LINE, toggle, type Line, type StageId } from './logic'

const SYSTEMS: System[] = ['github', 'gitlab']
const FULL: Line = (['lint', 'leaks', 'test', 'scan', 'staging', 'approve'] as StageId[]).reduce(toggle, START_LINE)

describe('конвейер текстом', () => {
  it('в файле ровно те этапы, что включены на ленте, и в том же порядке', () => {
    for (const system of SYSTEMS)
      for (const line of [START_LINE, FULL, move(FULL, 'lint', -1)]) {
        const names = [...textOf(fileOf(system, line)).matchAll(system === 'github' ? /^ {2}([a-z]+):$/gm : /^([a-z]+):$/gm)].map((match) => match[1]).filter((name) => name !== 'workflow')
        expect(names).toEqual(enabled(line).map((id) => JOB[id]))
      }
  })

  it('порядок держат needs в GitHub и строка stages в GitLab', () => {
    const moved = move(FULL, 'lint', -1)
    const jobs = enabled(moved).map((id) => JOB[id])
    expect([...textOf(fileOf('github', moved)).matchAll(/needs: (\w+)/g)].map((match) => match[1])).toEqual(jobs.slice(0, -1))
    expect(textOf(fileOf('gitlab', moved))).toContain(`stages: [${jobs.join(', ')}]`)
  })

  it('журнал печатает ту же команду, что стоит в файле', () => {
    for (const system of SYSTEMS) {
      const text = textOf(fileOf(system, FULL))
      for (const id of enabled(FULL)) expect(text).toContain(COMMAND[system][id])
    }
  })

  it('паролей в файле нет, занятые в GitLab имена заданиям не даны', () => {
    for (const system of SYSTEMS) expect(textOf(fileOf(system, FULL))).not.toMatch(/kruzhka|uchebnyj/)
    expect(Object.values(JOB).filter((name) => ['image', 'services', 'cache', 'variables', 'stages', 'default'].includes(name))).toEqual([])
  })

  it('у каждого этапа есть хотя бы одно пояснение', () => {
    for (const system of SYSTEMS) for (const { id, lines } of fileOf(system, FULL)) expect([system, id, lines.some(([, note]) => note)]).toEqual([system, id, true])
  })
})
