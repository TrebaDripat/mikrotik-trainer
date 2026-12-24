import { describe, expect, it } from 'vitest'
import { runLine, shopServer } from '@/core/shell'
import { plain } from '@/shared/bench/ansi'
import { DIRS, dirAt, HOME, nearby, onRoute, RIDDLES, run, START, type Walk } from './logic'

const walk = (...lines: string[]) => lines.reduce<Walk>(run, START)
/** То же самое в настоящем учебном терминале. */
const terminal = (...lines: string[]) =>
  lines.reduce(
    ({ state }, line) => {
      const { state: next, out } = runLine(state, line)
      return { state: next, out: plain(out).trimEnd() }
    },
    { state: shopServer(), out: '' },
  )

describe('прогулка по папкам', () => {
  it('карта совпадает с учебным сервером', () => {
    for (const { path } of DIRS) expect(run(START, `ls ${path}`).log.at(-1)!.out, path).toBe(terminal(`ls ${path}`).out)
  })

  it('команды отвечают теми же словами, что и терминал', () => {
    const trips = [['cd /etc/nginx', 'pwd'], ['cd ..', 'ls'], ['cd ../../var/log', 'cd nginx', 'pwd'], ['cd etc'], ['cd /etc/hosts'], ['cd /root'], ['ls /root'], ['ls nofile'], ['cd /nofile/x'], ['cd /opt/shop', 'cd', 'pwd'], ['cd /opt', 'cd -'], ['cd ~/', 'cd ../..', 'pwd'], ['cd /', 'cd ..', 'pwd']]
    for (const lines of trips) {
      const [here, there] = [walk(...lines), terminal(...lines)]
      expect(here.log.at(-1)!.out, lines.join('; ')).toBe(there.out)
      expect(here.cwd, lines.join('; ')).toBe(there.state.cwd)
    }
  })

  it('сразу после входа возвращаться некуда, и bash так и говорит', () => {
    expect(walk('cd -')).toMatchObject({ cwd: HOME, log: [{}, { out: '-bash: cd: OLDPWD not set' }] })
    expect(walk('cd /etc', 'cd -').cwd).toBe(HOME)
  })

  it('короткий путь ведёт в разные места, полный всегда в одно', () => {
    expect([walk('cd /var/log', 'cd nginx').cwd, walk('cd /etc', 'cd nginx').cwd]).toEqual(['/var/log/nginx', '/etc/nginx'])
    expect([walk('cd /tmp', 'cd /etc/nginx').cwd, walk('cd /srv/backups', 'cd /etc/nginx').cwd]).toEqual(['/etc/nginx', '/etc/nginx'])
  })

  it('за край карты не уходит и честно говорит об этом', () => {
    expect(walk('cd /usr/bin')).toMatchObject({ cwd: HOME, log: [{}, { out: expect.stringContaining('тренажёр:') }] })
    expect(walk('cat notes.txt').log.at(-1)!.out).toContain('тренажёр:')
  })

  it('подсказанные шаги и ответы на вопросы есть на карте', () => {
    for (const { path } of DIRS) for (const line of nearby(path)) expect(run({ ...START, cwd: path }, line).cwd, line).not.toBe(path)
    for (const { at } of RIDDLES) expect(dirAt(at)).toBeDefined()
    expect([onRoute('/var', '/var/log/nginx'), onRoute('/var/www', '/var/log/nginx'), onRoute('/opt', '/')]).toEqual([true, false, false])
  })
})
