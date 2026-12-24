import { setLoad, setNode, tickMachine } from '@/core/cluster'
import { completeLine, runLine, type Machine } from '@/core/shell'
import type { Manual, RunResult } from '@/shared/bench'
import { isDark } from './look'

/**
 * То, что на картинке делают мышкой, словами. Питание серверов - настоящими командами,
 * а толпу покупателей в жизни командой не зовут, поэтому слово для неё придумано и написано по-русски.
 */
const PEOPLE = 'покупатели'
const MOST = 600
const POWER_OFF = /^sudo (systemctl )?(poweroff|halt)$|^sudo shutdown( -h)? now$/

export const HAND_MANUALS: Record<string, Manual> = {
  [PEOPLE]: { about: 'слово тренажёра: сколько людей пришло в магазин', args: ['запросов в секунду'] },
  ssh: { about: 'заходит на другой сервер и выполняет там команду', args: ['на какой сервер', 'что там выполнить', 'что именно'] },
  etherwake: { about: 'будит выключенный компьютер по сети', args: ['какой'] },
}

/** Столько проходит, пока набирают команду: как у остальных строк терминала. */
const later = (m: Machine) => tickMachine(m, 4_000)
const reply = (state: Machine, out: string, code: number): RunResult<Machine> => ({ state: { ...state, last: code }, out: out && `${out}\n`, code })

function people(m: Machine, what = ''): RunResult<Machine> {
  if (!m.kube || !/^\d+$/.test(what) || Number(what) > MOST) return reply(m, `тренажёр: сколько запросов в секунду? Число от 0 до ${MOST}, например: ${PEOPLE} 240`, 1)
  return reply({ ...m, kube: setLoad(m.kube, Number(what)) }, `теперь в магазин приходит ${what} запросов в секунду`, 0)
}

function ssh(m: Machine, target: string, line: string): RunResult<Machine> {
  const host = target.replace(/^.*@/, '')
  const now = later(m)
  const node = now.kube?.nodes.find((item) => item.name === host || item.ip === host)
  if (!now.kube || !node) return reply(now, `ssh: Could not resolve hostname ${host}: Name or service not known`, 255)
  if (isDark(now.kube, node)) return reply(now, `ssh: connect to host ${host} port 22: Connection timed out`, 255)
  if (POWER_OFF.test(line)) return reply({ ...now, kube: setNode(now.kube, node.name, false) }, `Connection to ${host} closed by remote host.`, 255)
  return reply(now, `тренажёр: на серверах кластера здесь можно только sudo poweroff, остальное делают через kubectl`, 1)
}

function wake(m: Machine, name: string): RunResult<Machine> {
  const now = later(m)
  if (!now.kube?.nodes.some((node) => node.name === name)) return reply(now, `тренажёр: какой сервер разбудить? Есть ${now.kube?.nodes.map((node) => node.name).join(', ')}`, 1)
  return reply({ ...now, kube: setNode(now.kube, name, true) }, '', 0)
}

/** Строка терминала: почти всё выполняет учебная оболочка. */
export function run(m: Machine, line: string): RunResult<Machine> {
  const words = line.trim().split(/\s+/)
  const [first = '', second = '', ...rest] = words
  if (first === PEOPLE) return people(m, second)
  if (first === 'ssh' && second) return ssh(m, second, rest.join(' '))
  return first === 'sudo' && second === 'etherwake' ? wake(m, rest[0] ?? '') : runLine(m, line)
}

export function complete(m: Machine, line: string): string[] {
  const word = line.trimStart()
  const named = /^(ssh|sudo etherwake) (\S*)$/.exec(word)
  if (named) return (m.kube?.nodes ?? []).map((node) => node.name).filter((name) => name.startsWith(named[2]!))
  return word !== '' && PEOPLE.startsWith(word) ? [PEOPLE] : completeLine(m, line)
}
