import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import type { Command } from '../types'

export const topic = 'Люди и группы'

const manual: Manual = { about: 'меняет пользователя: добавляет его в группу', flags: { '-a': 'добавить к прежним группам, а не заменить их', '-G': 'в какую группу' }, takes: ['-G'], args: ['кого'] }

const usermod: Command = {
  manual,
  run: (ctx) => {
    const opts = parseArgs(ctx, manual)
    if (isResult(opts)) return opts
    const { m, user } = ctx
    const [group, [name]] = [opts.get('-G'), opts.rest]
    // Без -a настоящий usermod выкинул бы из всех прежних групп, и sudo тоже: такого здесь не делаем.
    if (!opts.has('-a') || !group || !name) return notHere('usermod здесь добавляет в группу: sudo usermod -aG docker deploy')
    if (user !== 'root') return { err: 'usermod: Permission denied.\nusermod: cannot lock /etc/passwd; try again later.\n', code: 1 }
    const person = m.users[name]
    if (!person) return { err: `usermod: user '${name}' does not exist\n`, code: 6 }
    const known = new Set([...Object.values(m.users).flatMap((one) => one.groups), ...(m.packages['docker.io'] ? ['docker'] : [])])
    if (!known.has(group)) return { err: `usermod: group '${group}' does not exist\n`, code: 6 }
    if (person.groups.includes(group)) return {}
    return { m: { ...m, users: { ...m.users, [name]: { ...person, groups: [...person.groups, group] } } }, out: 'тренажёр: на настоящем сервере новая группа заработает после нового входа. Здесь вход считаем новым\n' }
  },
}

export const commands: Record<string, Command> = { usermod }
