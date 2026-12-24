import { API_UNIT, isUp, shopServer, textOf, visit, withoutFiles, type Machine } from '@/core/shell'
import { all, any, saw, type LearnDef } from '@/shared/bench'
import { silentFor } from '../logs'

const PATH = '/etc/systemd/system/shop-api.service'
const NAME = 'shop-api.service'

/** Программу запускали руками, окно закрыли, и она умерла вместе с ним. Файла службы никогда не было. */
function start(): Machine {
  const shop = silentFor(shopServer(), 26)
  const bare: Machine = withoutFiles(
    {
      ...shop,
      units: Object.fromEntries(Object.entries(shop.units).filter(([name]) => name !== NAME)),
      procs: shop.procs.filter((proc) => proc.unit !== NAME),
      journal: shop.journal.filter((line) => line.unit !== NAME),
    },
    PATH,
  )
  const visited = [22, 14, 5].reduce((m, minutes) => visit({ ...m, now: shop.now - minutes * 60_000 }, { path: '/api/products' }).m, bare)
  return { ...visited, now: shop.now }
}

const pidOf = (m: Machine) => m.units[NAME]?.pid ?? null
const written = (m: Machine) => /^ExecStart=.*app\.py/m.test(textOf(m, PATH))

export const work: LearnDef<Machine> = {
  id: 'run-service',
  kind: 'learn',
  intro: 'Программу магазина Илья запускал руками, из своего окна терминала. Полчаса назад он закрыл ноутбук, и каталог умер вместе с окном. Сделаем из программы [[service|службу]]: за ней будет следить сам сервер.',
  start,
  steps: [
    {
      id: 'missing',
      ask: 'Посмотри, что видит покупатель и что знает о программе сервер',
      why: 'Сначала снаружи, потом изнутри. `systemctl` управляет службами: спросим его о `shop-api`.',
      commands: ['curl -I https://shop.example/api/products', 'systemctl status shop-api'],
      done: all(saw(/502 Bad Gateway/), saw(/shop-api\.service could not be found/)),
      saw: '`nginx` жив и отвечает `502`: отдать запрос некому. А `systemd` о `shop-api` никогда не слышал. Программа лежит в `/opt/shop`, но службой её никто не сделал.',
    },
    {
      id: 'unit',
      ask: 'Опиши службу в файле',
      why: 'Для `systemd` служба — это короткий текстовый файл: что запустить, от чьего имени и что делать, если упало. Свои файлы служб кладут в `/etc/systemd/system`.',
      commands: [`sudo nano ${PATH}`],
      file: {
        path: PATH,
        text: API_UNIT.replace('Restart=on-failure', 'Restart=always'),
        notes: [
          { line: 3, text: 'Запускаться после сети и базы: без них программе делать нечего.' },
          { line: 6, text: 'Работать под своим именем, а не от `root`.' },
          { line: 8, text: 'Отсюда программа узнает порт и адрес базы.' },
          { line: 9, text: 'Что запустить. Путь пишут целиком, от корня.' },
          { line: 10, text: 'Упала или её убили — поднять снова.' },
          { line: 14, text: 'Поднимать вместе с сервером, когда включат автозапуск.' },
        ],
      },
      done: ({ state }) => written(state),
      saw: 'Файл на месте, а лампочка api всё ещё не горит. Описать службу и запустить её — два разных действия.',
      slip: ({ state, before }) => (Object.keys(state.disk).some((path) => path !== PATH && path.endsWith('.service') && !before.disk[path]) ? `Файл сохранён в другом месте. \`systemd\` ищет его здесь: \`${PATH}\`.` : null),
    },
    {
      id: 'enable',
      ask: 'Запусти службу и включи ей автозапуск',
      why: '`daemon-reload` велит `systemd` перечитать файлы служб. Забудешь о нём после правки, и он будет работать по старой памяти. `enable` включает автозапуск, `--now` ещё и запускает прямо сейчас.',
      commands: ['sudo systemctl daemon-reload', 'sudo systemctl enable --now shop-api'],
      done: ({ state }) => isUp(state, 'shop-api') && state.units[NAME]?.enabled === true,
      saw: '`Created symlink` — это и есть автозапуск: в папке того, что поднимают при загрузке, появилась ссылка на твой файл. А на картинке загорелась лампочка api.',
      slip: ({ state }) =>
        isUp(state, 'shop-api') ? 'Служба работает, но после перезагрузки сама не поднимется. Добавь `sudo systemctl enable shop-api`.'
        : state.units[NAME]?.active === 'failed' ? 'Служба не поднялась. Причину она уже написала: `journalctl -u shop-api -n 20`.'
        : state.units[NAME]?.enabled ? 'Автозапуск включён, а сама служба ещё не запущена: `sudo systemctl start shop-api`.'
        : null,
    },
    {
      id: 'alive',
      ask: 'Проверь службу и магазин',
      why: '`systemctl` молчит, когда у него всё получилось. Жива ли программа на самом деле, скажет `status`, а окончательный ответ всегда за магазином.',
      commands: ['systemctl status shop-api', 'curl -sS https://shop.example/api/products'],
      done: all(saw(/active \(running\)|^active$/m), saw(/Кружка/)),
      saw: '`active (running)` — работает сейчас. `enabled` в строке `Loaded` — поднимется сама. Запомни число после `Main PID`: это номер [[process|процесса]], и сейчас он сменится.',
    },
    {
      id: 'kill',
      ask: 'Убей программу и посмотри, кто её поднимет',
      why: 'Устроим аварию сами, пока она никому не вредит. `pgrep -f` находит номер процесса, `$( )` подставляет его в строку, а `kill -9` обрывает программу на полуслове.',
      commands: ['sudo kill -9 $(pgrep -f app.py)', 'systemctl status shop-api'],
      done: ({ state, before, ran }) => isUp(state, 'shop-api') && pidOf(state) !== pidOf(before) && ran.some(({ out }) => out.includes(String(pidOf(state)))),
      saw: 'Номер `Main PID` другой: прошлую программу убили, а `systemd` тут же запустил новую. Внизу об этом есть запись: `code=killed`, а за ней `Started`. Без службы магазин лежал бы, пока кто-нибудь не заметит.',
      slip: ({ state }) => (state.units[NAME]?.active === 'inactive' || state.units[NAME]?.active === 'failed' ? 'Служба остановлена, и сама она не вернётся. Проверь в её файле строку `Restart=always`, потом `sudo systemctl daemon-reload` и `sudo systemctl start shop-api`.' : null),
    },
    {
      id: 'reboot',
      ask: 'Перезагрузи сервер и проверь, что магазин вернулся сам',
      why: 'Главная проверка автозапуска. Хостинг перезагрузит сервер ночью и тебя не спросит, поэтому лучше узнать сейчас.',
      commands: ['sudo reboot', 'systemctl status shop-api'],
      done: (now) => now.state.boot !== now.before.boot && isUp(now.state, 'shop-api') && any(saw(/active \(running\)|^active$/m), saw(/Кружка/))(now),
      saw: 'Сервер выключился, включился, и `systemd` поднял всё, что стоит в автозапуске: базу, программу, `nginx`. Ночью будет так же, без тебя.',
      slip: ({ state, before }) => (state.boot !== before.boot && !isUp(state, 'shop-api') ? 'Сервер поднялся, а программа нет: ей не включили автозапуск. `sudo systemctl enable --now shop-api`.' : null),
    },
  ],
  outro: [
    'Программа, запущенная руками, живёт до закрытия окна. Служба живёт, пока жив сервер.',
    'В файле службы три главных ответа: что запустить, от чьего имени и что делать, если упало.',
    '`start` запускает сейчас, `enable` — после перезагрузки. Забыть можно любое из двух, поэтому пишут `enable --now`.',
  ],
}
