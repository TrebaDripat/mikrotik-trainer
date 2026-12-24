import { nextRuns, serverDump, SHOP, shopServer, START, text, textOf, withFiles, type Machine } from '@/core/shell'
import { all, saw, tried, type LearnDef } from '@/shared/bench'

const DAY = 86_400_000
const SCRIPT = '/usr/local/bin/backup.sh'
const { name, user, password } = SHOP.database

/** Копии делали руками, когда вспоминали: три за пять недель. */
function start(): Machine {
  const copy = (days: number, orders: number) => text(serverDump(orders, START - days * DAY), { owner: 'deploy', days })
  return withFiles(shopServer(), {
    '/home/deploy/.pgpass': text(`localhost:5432:${name}:${user}:${password}\n`, { owner: 'deploy', mode: 0o600, days: 33 }),
    '/srv/backups/shop-2027-02-08.sql': copy(36, 1290),
    '/srv/backups/shop-2027-02-24.sql': copy(20, 1741),
    '/srv/backups/shop-2027-03-11.sql': copy(5, 1986),
  })
}

/** Копия за этот день лежит на месте, и в ней есть заказы. */
const hasCopy = (m: Machine, day: string) => /COPY public\.orders[^\n]*\n\d/.test(textOf(m, `/srv/backups/shop-${day}.sql`))
/** Скрипт с копированием: имя и папку ученик мог выбрать свои. */
const scriptOf = (m: Machine) => Object.values(m.disk).find((node) => node.kind === 'file' && node.text.startsWith('#!') && node.text.includes('pg_dump'))
const scheduled = (m: Machine) => Object.values(m.crontabs).some((lines) => lines.split('\n').some((line) => /backup|pg_dump/.test(line) && nextRuns(line, m.now, 1).length > 0))

export const work: LearnDef<Machine> = {
  id: 'night-backup',
  kind: 'learn',
  intro: 'Заказы магазина лежат в одной базе на одном диске. Копии здесь делали руками, когда вспоминали. Сегодня это дело перейдёт к серверу: он будет делать копию сам, в три часа ночи.',
  start,
  steps: [
    {
      id: 'old',
      ask: 'Посмотри, какие копии уже есть',
      why: 'Они лежат в `/srv/backups`, в имени стоит день. Размер тоже важен: пустая копия ничем не лучше никакой.',
      commands: ['ls -lh /srv/backups'],
      done: saw(/shop-2027-03-11\.sql/),
      saw: 'Три копии за пять недель, самой свежей пять дней. Сломайся диск сейчас, пропали бы все заказы после 11 марта. Память подводит, поэтому такие дела отдают расписанию.',
    },
    {
      id: 'by-hand',
      ask: 'Сделай копию руками',
      why: '`pg_dump` читает базу и печатает команды, из которых она соберётся заново. `-h` говорит, где база, `-U` — под какой ролью войти, последнее слово — как она называется. Пароль программа сама возьмёт из файла `~/.pgpass`, он уже на месте.',
      commands: ['pg_dump -h localhost -U shop shop > proba.sql', 'ls -lh proba.sql', 'tail -n 4 proba.sql'],
      done: saw(/PostgreSQL database dump/),
      slip: (now) => (saw(/role "deploy" does not exist|Peer authentication failed/)(now) ? 'База пускает не всех: у неё свои роли. Назови сервер и роль: `-h localhost -U shop`.' : null),
      saw: 'Копия — обычный текст: сначала `CREATE TABLE` заново создаёт таблицу, потом идут строки с заказами. Слова `dump complete` в самом конце значат, что `pg_dump` закончил работу. Копия без них неполная.',
    },
    {
      id: 'script',
      ask: 'Запиши эти действия в скрипт',
      why: 'Расписание умеет запускать команды, но думать за тебя не будет. Пусть [[script|скрипт]] сам поставит в имя сегодняшний день и сам уберёт старые копии, чтобы диск не кончился.',
      commands: [`sudo nano ${SCRIPT}`],
      file: {
        path: SCRIPT,
        text: `#!/bin/bash
set -euo pipefail

DIR=/srv/backups
FILE="$DIR/shop-$(date +%F).sql"

pg_dump -h localhost -U shop shop > "$FILE"
find "$DIR" -name 'shop-*.sql' -mtime +14 -delete
echo "$(date +%F) копия готова: $FILE"
`,
        notes: [
          { line: 1, text: 'Какой программе отдать файл: `bash`.' },
          { line: 2, text: 'Споткнулся на любой строке — остановись. Иначе после неудачной копии скрипт спокойно удалил бы старые.' },
          { line: 5, text: '`$(date +%F)` превратится в сегодняшний день, `2027-03-16`. У каждой ночи своё имя, копии не затирают друг друга.' },
          { line: 8, text: 'Удалить копии старше двух недель: `-mtime +14`. Эта строка нарочно стоит после `pg_dump`.' },
          { line: 9, text: 'Отчёт в одну строку: по нему утром видно, что ночь прошла не зря.' },
        ],
      },
      done: ({ state }) => scriptOf(state) !== undefined,
      saw: 'Файл лежит в `/usr/local/bin`: там место для своих программ. Хозяин у него `root`, поэтому переписать скрипт, который работает по ночам, сможет только он.',
    },
    {
      id: 'rights',
      ask: 'Разреши запуск и проверь скрипт руками',
      why: 'Новый файл — просто текст: права на запуск, буквы `x`, у него нет. Знак `&&` запустит скрипт, только если право удалось дать. И ещё правило: в расписание ставят то, что уже сработало руками. Ночью ошибку никто не увидит.',
      commands: [`ls -l ${SCRIPT}`, `sudo chmod +x ${SCRIPT} && ${SCRIPT}`],
      done: ({ state }) => hasCopy(state, '2027-03-16'),
      slip: (now) => {
        const node = scriptOf(now.state)
        if (saw(/Permission denied/)(now) && node && !(node.mode & 0o111)) return 'У файла нет права на запуск. Дай его: `sudo chmod +x` и путь к скрипту.'
        return saw(/no password supplied/)(now) ? 'Пароль не нашёлся: файл `.pgpass` лежит дома у `deploy`, а у `root` его нет. Запусти скрипт без `sudo`.' : null
      },
      saw: 'Скрипт отчитался последней строкой. Если бы `pg_dump` споткнулся, этой строки не было бы: `set -e` остановил бы всё раньше.',
    },
    {
      id: 'look',
      ask: 'Убедись, что копия настоящая',
      why: 'Скрипт сказал «готова», но верить лучше файлу. Смотри на дату, на размер и на то, что стало со старыми копиями.',
      commands: ['ls -lh /srv/backups'],
      done: saw(/shop-2027-03-16\.sql/),
      saw: 'Сегодняшняя копия весит не меньше прежней, значит, она не пустая. Февральских больше нет: их убрал `find`. Мартовской пять дней, и она осталась.',
    },
    {
      id: 'schedule',
      ask: 'Поставь скрипт в расписание на три часа ночи',
      why: '`crontab -e` открывает твоё расписание для [[cron]]. Слева пять полей: минута, час, день месяца, месяц, день недели, звёздочка значит «любой». Дальше команда с полным путём.',
      commands: ['crontab -e', 'crontab -l'],
      file: {
        path: '/tmp/crontab.deploy/crontab',
        text: `# минута час день месяц день-недели команда\n0 3 * * * ${SCRIPT} >> /home/deploy/backup.log 2>&1\n`,
        notes: [{ line: 2, text: '`0 3 * * *` — каждый день в 03:00. `>> … 2>&1` дописывает в файл и отчёт, и ошибки: сам `cron` их никому не покажет.' }],
      },
      done: ({ state }) => scheduled(state),
      slip: (now) => (saw(/errors in crontab file/)(now) ? 'В строке ошибка, и расписание не записалось. Полей перед командой ровно пять.' : null),
      saw: 'Расписание записано, `crontab -l` его покажет. У каждого пользователя оно своё: это принадлежит `deploy`, и скрипт пойдёт от его имени.',
    },
    {
      id: 'night',
      ask: 'Промотай часы до утра и посмотри, что появилось',
      why: 'Ждать трёх часов не будем. Команда `night` есть только в тренажёре: она переводит часы на шесть утра, и всё, что стоит в расписании, срабатывает по дороге.',
      commands: ['night', 'ls -lh /srv/backups'],
      done: all<Machine>(saw(/shop-2027-03-17\.sql/), ({ state }) => hasCopy(state, '2027-03-17')),
      slip: (now) => (tried(/\bnight\b/)(now) && !hasCopy(now.state, '2027-03-17') ? 'Ночь прошла, а копии за 17 марта нет. Что сказал скрипт, ищи в `backup.log`, запускали ли его вообще — в `journalctl -u cron`.' : null),
      saw: 'Новая копия сделана в 03:00, пока все спали. Имя у неё своё: день в нём подставляется каждый раз заново. Рядом в списке стоял `certbot.timer`, он дважды в сутки проверяет срок сертификата.',
    },
    {
      id: 'traces',
      ask: 'Найди следы ночного запуска',
      why: 'Через месяц спросят, работают ли копии. Ответ ищут в двух местах: `cron` пишет в журнал, что запустил команду, а скрипт пишет в свой файл, что у него вышло.',
      commands: ['journalctl -u cron -n 3', 'cat backup.log'],
      done: all<Machine>(saw(/CRON\[\d+\]: \(\w+\) CMD/), tried(/\.log\b/)),
      saw: 'Строка `CMD` говорит только о запуске. Получилось или нет, `cron` не знает: это видно по отчёту скрипта и по самому файлу.',
    },
  ],
  outro: [
    'Ночная копия — это скрипт, право на запуск, строка в `crontab` и файл, куда скрипт пишет отчёт.',
    'Сначала руками, потом по расписанию.',
    'Копия на том же сервере спасёт от ошибки в базе, но не от сгоревшего диска. Поэтому вторую кладут на другую машину.',
    'Копию иногда разворачивают для проверки: пока из неё ни разу не поднимали базу, это только надежда.',
  ],
}
