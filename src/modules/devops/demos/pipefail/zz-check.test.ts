import { it } from 'vitest'
import type { Lesson } from '@/modules/path/types'
import { plain } from '@/shared/bench/ansi'
import { explainLine } from '@/shared/bench/explain'
import { MANUALS, passTime, runLine, shopServer, START } from '@/core/shell'

const MINE = ['bash-script', 'exit-codes', 'cron', 'yaml-json', 'env-config', 'git-why', 'git-commit', 'git-branches', 'git-conflict', 'git-remote', 'git-undo', 'pull-request']
const files = import.meta.glob<{ lesson: Lesson }>(['../../lessons/*.ts', '!../../lessons/*.test.ts'], { eager: true })
const run = (line: string, m = shopServer()) => {
  const result = runLine(m, line)
  return `$ ${line}\n${plain(result.out).trimEnd()}\n[${result.code}]`
}
it('команды для терминала', () => {
  for (const id of MINE) for (const place of files[`../../lessons/${id}.ts`]!.lesson.commands ?? []) if (place.open) console.log(`# ${id}\n${run(place.run[0]!)}`)
  console.log('# варианты')
  const later = passTime(shopServer(), START + 24 * 3_600_000).m
  for (const line of ['journalctl -u cron --since today -g CMD', 'journalctl -u cron -n 5', 'curl -s http://127.0.0.1:8080/api/products | jq .', 'systemctl list-timers', 'git --version']) console.log(run(line))
  console.log(run('journalctl -u cron --since today -g CMD', later))
  console.log(JSON.stringify(explainLine('journalctl -u cron --since today -g CMD', MANUALS)))
})
