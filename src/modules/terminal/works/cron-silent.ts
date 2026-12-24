import { childrenOf, passTime, SHOP, shopServer, START, stopUnit, text, textOf, withFiles, type Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'

const DAY = 86_400_000
const DIR = '/srv/backups'
const SCRIPT = '/home/deploy/backup.sh'
const { name, user, password } = SHOP.database

const script = (more: string) => `#!/bin/bash
set -euo pipefail

pg_dump -h localhost -U shop shop > "${DIR}/shop-$(date +%F).sql"
${more}echo "$(date +%F) копия готова"
`

/** Тринадцать дней жизни сервера: сначала копии делались, потом скрипт залили заново, и право на запуск пропало. */
function start(): Machine {
  const shop = shopServer()
  let m = withFiles(
    { ...shop, now: START - 13 * DAY, orders: shop.orders - 13 * 19, crontabs: { deploy: `# копия базы каждую ночь\n0 3 * * * ${SCRIPT}\n` } },
    { [SCRIPT]: text(script(''), { owner: 'deploy', mode: 0o755 }), '/home/deploy/.pgpass': text(`localhost:5432:${name}:${user}:${password}\n`, { owner: 'deploy', mode: 0o600 }) },
  )
  for (let left = 13; left > 0; left--) {
    if (left === 7) m = withFiles(m, { [SCRIPT]: text(script(`find ${DIR} -name 'shop-*.sql' -mtime +30 -delete\n`), { owner: 'deploy' }) })
    m = passTime({ ...m, orders: m.orders + 19 }, m.now + DAY).m
  }
  return m
}

/** Копии, сделанные позже этого часа. Пустой файл копией не считается. */
const copiesSince = (m: Machine, at: number) => childrenOf(m.disk, DIR).filter((file) => m.disk[`${DIR}/${file}`]!.mtime > at && /COPY public\.orders[^\n]*\n\d/.test(textOf(m, `${DIR}/${file}`)))
/** Сколько раз на сервере записана жалоба pg_dump: в любом файле или в журнале. */
const complaints = (m: Machine) => [...Object.values(m.disk).map((node) => (node.kind === 'file' ? node.text : '')), ...m.journal.map((line) => line.text)].reduce((sum, body) => sum + body.split('pg_dump: error').length - 1, 0)

export const work: FixDef<Machine> = {
  id: 'cron-silent',
  kind: 'fix',
  start,
  known: ['Магазин работает, заказы на месте.', 'Расписание настроили в начале месяца, и первые дни копии появлялись каждое утро.', 'Неделю назад Илья дополнил скрипт. Говорит, у него всё работает.'],
  checks: [
    { text: 'Есть копия не старше суток', ok: (m) => copiesSince(m, m.now - DAY).length > 0 },
    { text: 'Следующей ночью копия появится сама', ok: (m) => copiesSince(passTime(m, m.now + DAY).m, m.now).length > 0 },
    // Проверяем делом: останавливаем базу, проматываем ночь и ищем, осталась ли хоть где-то причина.
    { text: 'Если копия сорвётся, причина где-то останется', ok: (m) => complaints(passTime(stopUnit(m, 'postgresql').m, m.now + DAY).m) > complaints(m) },
  ],
  careless: (m, before) => {
    const node = m.disk[SCRIPT]
    if (node && node.mode & 0o002) return 'Скрипт теперь может переписать кто угодно, а ночью его запустит `cron`. Для запуска хватит `chmod 755`.'
    if (m.crontabs.root?.includes(SCRIPT)) return `Скрипт перешёл к \`root\`, а править его по-прежнему может \`deploy\`: кто войдёт под его именем, получит весь сервер. Верни задание в расписание \`deploy\`.`
    return childrenOf(before.disk, DIR).some((file) => !m.disk[`${DIR}/${file}`]) ? 'Пропали прежние копии. Их не трогают, пока новые не начали появляться каждую ночь.' : null
  },
  hints: [
    'Сначала пойми, запускали ли скрипт вообще. Что стоит в расписании, покажет `crontab -l`, что было ночью — `journalctl -u cron -n 20`. И посмотри на даты: `ls -l /srv/backups`.',
    '`CMD` значит, что `cron` запускал команду каждую ночь. `discarding output` — что она при этом что-то сказала, а ответ выбросили. Повтори команду из расписания руками и услышишь его.',
    'У скрипта нет права на запуск: `chmod +x /home/deploy/backup.sh`. Потом запусти его руками, а в `crontab -e` допиши после команды `>> /home/deploy/backup.log 2>&1`.',
  ],
  debrief: {
    cause: 'Неделю назад скрипт залили заново, и право на запуск пропало: было `-rwxr-xr-x`, стало `-rw-r--r--`. Каждую ночь `cron` запускал его и получал `Permission denied`. Ответ никуда не направили, почты на сервере нет, и отказ семь раз подряд выбросили.',
    path: [
      'Найди последний хороший день: `ls -l /srv/backups`. Копии обрываются 9 марта.',
      'Спроси `cron`, запускал ли он: `journalctl -u cron -n 20`. Запускал, и рядом стоит `No MTA installed, discarding output`.',
      'Повтори команду из `crontab -l` руками. Ответ: `Permission denied`.',
      'Сверь с самим файлом: `ls -l backup.sh`. Его меняли 9 марта, и буквы `x` в правах нет.',
    ],
    prevent: 'Ответ ночного задания всегда направляют в файл: `>> backup.log 2>&1`. А ещё лучше, когда кто-то раз в день смотрит на возраст последней копии и поднимает шум: о тишине сам `cron` не расскажет.',
    lesson: 'cron',
  },
  solution: ['ls -l /srv/backups', 'journalctl -u cron -n 10', `chmod +x ${SCRIPT}`, SCRIPT, `echo '0 3 * * * ${SCRIPT} >> /home/deploy/backup.log 2>&1' | crontab -`],
}
