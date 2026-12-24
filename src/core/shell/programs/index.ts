import type { Program, Started } from '../types'
import { nginx } from './nginx'
import { api, postgres, worker } from './shop'

/** Простые службы, которым для запуска ничего не нужно. */
const quiet = (match: RegExp, started: Omit<Started, 'ok' | 'log'> & { log?: string[] }): Program => ({ match: (command) => match.test(command), start: () => ({ ok: true, log: [], ...started }) })

/** Все программы, которые умеет запускать учебный сервер. Первая подходящая побеждает. */
export const PROGRAMS: Program[] = [
  nginx,
  api,
  worker,
  postgres,
  quiet(/\bsshd\b/, { ports: [{ proto: 'tcp', ip: '0.0.0.0', port: 22 }], mem: 8 }),
  quiet(/\bcron\b/, { log: ['(CRON) INFO (Running @reboot jobs)'], mem: 3 }),
  quiet(/\bredis-server\b/, { ports: [{ proto: 'tcp', ip: '127.0.0.1', port: 6379 }], mem: 14 }),
  quiet(/\bdockerd\b/, { mem: 92, cpu: 0.4 }),
  quiet(/\bpython3 -m http\.server\b/, { mem: 19 }),
]

export const programFor = (command: string) => PROGRAMS.find((program) => program.match(command))
