import { describe, expect, it } from 'vitest'
import { guardLine, runScript, verdict, WIRINGS } from './logic'

const all = [false, true].flatMap((e) => [false, true].map((pipefail) => ({ e, pipefail })))

describe('скрипт, у которого упала вторая строка', () => {
  it('в трубе одного -e мало: код берут у gzip', () => {
    expect(runScript('pipe', { e: true, pipefail: false })).toMatchObject({ second: 0, code: 0, oldKept: false, fresh: { bytes: 20 } })
    expect(runScript('pipe', { e: true, pipefail: true })).toMatchObject({ second: 1, code: 1, oldKept: true, lines: ['ok', 'failed', 'skipped', 'skipped'] })
  })

  it('pipefail без -e честно считает, но не останавливает', () => {
    expect(runScript('pipe', { e: false, pipefail: true })).toMatchObject({ second: 1, code: 0, oldKept: false })
  })

  it('без трубы хватает -e, а || true не спасает ничто', () => {
    expect(runScript('plain', { e: true, pipefail: false }).oldKept).toBe(true)
    expect(all.every((guards) => !runScript('swallowed', guards).oldKept && runScript('swallowed', guards).code === 0)).toBe(true)
  })

  it('копия цела ровно тогда, когда скрипт признался в ошибке', () => {
    for (const { id } of WIRINGS) for (const guards of all) expect(runScript(id, guards).oldKept).toBe(runScript(id, guards).code !== 0)
  })

  it('слова не расходятся с картинкой', () => {
    for (const { id } of WIRINGS) for (const guards of all) expect(verdict(id, guards).includes('цела'), `${id} ${guardLine(guards)}`).toBe(runScript(id, guards).oldKept)
    expect(guardLine({ e: true, pipefail: true })).toBe('set -eo pipefail')
    expect(guardLine({ e: false, pipefail: true })).toBe('set -o pipefail')
  })
})
