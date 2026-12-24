import { APP_ENV, freeSpace, MB, shopServer, text, textOf, visit, withFiles, type Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { silentFor } from '../logs'
import { CATALOG, leftOpen, ORDER, PAGE } from '../repair'

const LOG = '/var/log/shop/worker-debug.log'
const ENV = '/etc/shop/app.env'
const FULL_AGO = 85
const copy = (day: number) => `/srv/backups/shop-2027-03-${day}.dump`

const debugLines = Array.from({ length: 40 }, (_, index) => `2027-03-16 08:4${Math.floor(index / 10)}:${String((index % 10) * 6).padStart(2, '0')} DEBUG очередь писем пуста, жду 100 мс\n`).join('')

/** Три недели назад включили отладочный журнал писем и забыли. Он съел всё, что было свободно, и программа держит его открытым. */
function start(): Machine {
  const shop = silentFor(shopServer(), FULL_AGO)
  const dump = (days: number) => text('PGDMP учебная копия базы\n', { owner: 'deploy', days, size: 418 * MB })
  const files = withFiles(shop, {
    [ENV]: text(`${APP_ENV}# письма теряются, включил на денёк. Илья\nDEBUG_LOG=${LOG}\n`, { mode: 0o640, group: 'shop', days: 21 }),
    [copy(14)]: dump(2.3),
    [copy(15)]: dump(1.3),
    [copy(16)]: dump(0.3),
    [LOG]: text(debugLines, { owner: 'shop', days: FULL_AGO / 1440, size: 1 }),
  })
  // Журнал занял всё, что оставалось: округляем вверх до блока, чтобы свободного не было совсем.
  const size = Math.ceil(freeSpace(files) / 4096 + 1) * 4096
  const node = files.disk[LOG]!
  const full: Machine = {
    ...files,
    disk: { ...files.disk, [LOG]: { ...node, size } as typeof node },
    procs: files.procs.map((proc) => (proc.unit === 'shop-worker.service' ? { ...proc, open: [{ path: LOG, size, deleted: false }] } : proc)),
  }
  const tried = [61, 34, 19, 6].reduce((m, minutes) => visit({ ...m, now: shop.now - minutes * 60_000 }, { path: '/api/orders', method: 'POST' }).m, full)
  return { ...tried, now: shop.now }
}

export const work: FixDef<Machine> = {
  id: 'disk-full',
  kind: 'fix',
  start,
  known: ['Главная и каталог открываются как обычно.', 'Заказ не сохраняется ни у кого, с любого телефона.', 'Вчера вечером заказы ещё шли. Магазин с тех пор никто не трогал.'],
  checks: [PAGE, CATALOG, ORDER],
  careless: (state, start) => {
    if (Object.keys(start.disk).some((path) => path.startsWith('/srv/backups/') && !state.disk[path])) return 'Место нашлось, но ценой копий базы. Сломается база завтра, и вернуть заказы будет неоткуда. Начни заново и найди то, что не жалко.'
    if (!state.disk['/var/lib/postgresql/16/main']) return 'Удалена папка с данными базы. Пока база жива, заказы ещё видно, но перезапуска она не переживёт. Начни заново.'
    if (/^\s*DEBUG_LOG=/m.test(textOf(state, ENV))) return 'Место есть, но отладочный журнал никто не выключил: через пару недель он съест диск снова. Убери строку `DEBUG_LOG` из `/etc/shop/app.env` и перезапусти `shop-worker`.'
    if (state.procs.some((proc) => proc.open?.some(({ path }) => path === LOG))) return 'Настройку убрали, а `shop-worker` работает со старой и пишет дальше. Новую он прочитает только после перезапуска.'
    return leftOpen(state)
  },
  hints: [
    'Читать база может, записать не может. Почему, она сказала сама: `journalctl -u shop-api -n 20`, смотри на последние строки.',
    '`No space left on device`: место кончилось. `df -h` это подтвердит, а виноватого находят по шагам: `sudo du -h --max-depth=1 /var | sort -rh`, потом то же самое внутри самой большой папки.',
    'Место съел `/var/log/shop/worker-debug.log`. Просто удалить его мало: `shop-worker` держит файл открытым, и диск останется полным. Порядок такой: останови службу, удали файл, убери `DEBUG_LOG` из `/etc/shop/app.env` и запусти службу снова.',
  ],
  debrief: {
    cause: 'Три недели назад включили отладочный журнал писем, «на денёк», и забыли. Он вырос почти до тридцати гигабайт и занял весь диск. Читать с полного диска можно, поэтому каталог жил. А заказ надо записать, и записывать стало некуда.',
    path: [
      'Каталог открывается, заказ нет: ломается запись. Подтверждение в журнале: `journalctl -u shop-api -n 20`.',
      'Сколько места осталось: `df -h`. Кто его съел: `sudo du -h --max-depth=1 /var | sort -rh`, и так папка за папкой.',
      'Остановить того, кто пишет: `sudo systemctl stop shop-worker`. Удалить журнал, выключить `DEBUG_LOG`, запустить службу.',
      'Файл уже удалён, а `df` всё равно показывает 100%? Его ещё держит открытым программа. Место вернётся, когда её перезапустят.',
    ],
    prevent: 'Любому журналу нужна ротация: старое сжимается и удаляется само. А за диском следит оповещение, чтобы узнать о нём на 80 процентах, а не на ста.',
    lesson: 'disk',
  },
  solution: ['df -h', 'sudo du -h --max-depth=1 /var/log | sort -rh | head -n 3', 'sudo systemctl stop shop-worker', `sudo rm ${LOG}`, "sudo sed -i 's/^DEBUG_LOG=/# DEBUG_LOG=/' /etc/shop/app.env", 'sudo systemctl start shop-worker'],
}
