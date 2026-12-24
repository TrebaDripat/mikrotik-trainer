import type { Manual } from '@/shared/bench/types'
import { plural } from '@/shared/plural'
import { isResult, notHere, parseArgs } from '../args'
import { BLANK_CRONTAB, crontabFile, installCrontab, passTime } from '../cron'
import { clock, parts } from '../format'
import { FS_TEXT, isError, readFile } from '../fs'
import type { Command, Machine } from '../types'

export const topic = 'Работа по расписанию'

const manual: Manual = {
  about: 'твоё расписание для cron: что и когда запускать само',
  flags: { '-l': 'показать', '-e': 'открыть в редакторе', '-r': 'удалить целиком, без вопросов', '-u': 'чьё расписание; чужое только через sudo' },
  takes: ['-u'],
  args: ['файл с готовым расписанием: оно заменит прежнее; «-» значит взять из трубы'],
}

const crontab: Command = {
  manual,
  run: (ctx) => {
    const opts = parseArgs(ctx, manual)
    if (isResult(opts)) return opts
    const { m, user, stdin } = ctx
    const owner = opts.get('-u') ?? user
    if (opts.has('-u') && user !== 'root') return { err: 'must be privileged to use -u\n', code: 1 }
    if (!m.users[owner]) return { err: `crontab:  user \`${owner}' unknown\n`, code: 1 }
    const old = m.crontabs[owner]
    if (opts.has('-l')) return old === undefined ? { err: `no crontab for ${owner}\n`, code: 1 } : { out: old }
    if (opts.has('-r')) return old === undefined ? { err: `no crontab for ${owner}\n`, code: 1 } : { m: { ...m, crontabs: Object.fromEntries(Object.entries(m.crontabs).filter(([name]) => name !== owner)) } }
    if (opts.has('-e')) return { err: old === undefined ? `no crontab for ${owner} - using an empty one\n` : '', edit: { path: crontabFile(owner), text: old ?? BLANK_CRONTAB, fresh: false } }
    const [path] = opts.rest
    if (!path) return stdin === null ? notHere('crontab без ключа ждал бы строк с клавиатуры. Показать расписание: crontab -l, поправить: crontab -e') : install(m, owner, '-', stdin)
    const file = path === '-' ? { text: stdin ?? '' } : readFile(m, path, user)
    return isError(file) ? { err: `${path}: ${FS_TEXT[file]}\n`, code: 1 } : install(m, owner, path, file.text)
  },
}

function install(m: Machine, owner: string, label: string, text: string) {
  const { m: next, err } = installCrontab(m, owner, label, text)
  return { m: next, err, code: err ? 1 : 0 }
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const DAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота']
const HOUR = 3_600_000
/** Ближайшие шесть утра. */
const morningAfter = (at: number) => (Math.floor((at - 6 * HOUR) / (24 * HOUR)) + 1) * 24 * HOUR + 6 * HOUR
const SHOWN = 12

const night: Command = {
  builtin: true,
  manual: { about: 'тренажёр: проматывает часы сервера до шести утра и говорит, что сработало по расписанию. На настоящем сервере такой команды нет' },
  run: ({ m, tty }) => {
    // Из скрипта или из самого cron ночь проматывала бы ночь без конца.
    if (!tty) return notHere('night набирают руками, в скрипте и расписании ей делать нечего')
    const { m: next, runs } = passTime(m, morningAfter(m.now))
    const { day, monthNumber, weekdayNumber } = parts(next.now)
    const list = runs.slice(-SHOWN).map(({ at, who, command }) => `  ${clock(at).slice(0, 5)}  ${who}: ${command}\n`)
    const more = runs.length - list.length
    const what = runs.length === 0 ? 'По расписанию ничего не сработало.\n' : `Сработало по расписанию:\n${more > 0 ? `  … и до этого ещё ${more} ${plural(more, 'запуск', 'запуска', 'запусков')}\n` : ''}${list.join('')}Чем закончилось, расписание не знает: смотри файлы и journalctl -u cron.\n`
    return { m: next, out: `тренажёр: прошла ночь, на часах 06:00, ${DAYS[weekdayNumber]}, ${day} ${MONTHS[monthNumber - 1]}.\n${what}` }
  },
}

export const commands: Record<string, Command> = { crontab, night }
