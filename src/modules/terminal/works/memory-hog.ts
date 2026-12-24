import { catalogOpens, isUp, shopServer, text, withFiles, type Machine, type Proc } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { leftOpen, ORDER, PAGE } from '../repair'
import { waitOf } from '../scene'

const REPORT_PY = `import sys
from shop.db import connect

year = sys.argv[-1]
# все заказы за год сразу в память, потом посчитаю
orders = list(connect().execute("select * from orders, products"))
total = 0
while orders:
    total += orders.pop(0)["price"]
print(year, total)
`

/** Отчёт за год запустили днём, он «завис», и его запустили ещё раз. Две копии заняли оба ядра и почти всю память. */
function start(): Machine {
  const shop = shopServer()
  const report = (pid: number, minutes: number, cpu: number, mem: number): Proc => ({ pid, ppid: 1, user: 'deploy', command: 'python3 report.py --year 2026', cpu, mem, started: shop.now - minutes * 60_000, stat: 'R', ports: [] })
  const files = withFiles(shop, { '/home/deploy/reports/report.py': text(REPORT_PY, { owner: 'deploy', days: 0.07 }) })
  return { ...files, nextPid: 3120, procs: [...files.procs, report(2871, 71, 99.1, 1584), report(3015, 52, 98.9, 1541)] }
}

export const work: FixDef<Machine> = {
  id: 'memory-hog',
  kind: 'fix',
  start,
  known: ['Открывается всё, но очень медленно.', 'Ошибок в журнале программы нет.', 'Утром директор просил у кого-то отчёт за год.'],
  checks: [PAGE, ORDER, { text: 'Каталог открывается быстрее секунды', ok: (m) => catalogOpens(m) && waitOf(m) < 1 }],
  careless: (state) => (isUp(state, 'shop-worker') ? leftOpen(state) : 'Каталог ожил, но заодно остановлен `shop-worker`: письма о заказах больше не уходят. Подними его: `sudo systemctl start shop-worker`.'),
  hints: [
    'Ничего не сломано, всему просто не хватает сил. Посмотри, как себя чувствует сервер: `uptime` и `free -h`. Число ядер скажет `nproc`.',
    'Процессор занят целиком, памяти почти не осталось. Кто её съел, видно сразу, если поставить прожорливых наверх: `ps aux --sort=-%mem | head -n 5`.',
    'Две копии `report.py` заняли оба ядра и три гигабайта. К магазину они отношения не имеют, их запустили руками. Останови: `pkill -f report.py`.',
  ],
  debrief: {
    cause: 'Отчёт за год запустили прямо на сервере магазина. Он взял в память все заказы сразу и надолго задумался. Решили, что завис, и запустили ещё раз. Две копии заняли оба ядра и три гигабайта памяти из четырёх, а программе магазина остались крохи.',
    path: [
      'Медленно, но без ошибок — значит, не хватает сил. Нагрузка: `uptime`. Если `load average` дошёл до числа ядер из `nproc`, свободных рук нет.',
      'Память: `free -h`, колонка `available`.',
      'Кто всё занял: `ps aux --sort=-%mem | head -n 5`. Смотри на `%CPU`, `%MEM`, `START` и команду.',
      'Спросить хозяина и остановить: `kill` с номером процесса или `pkill -f report.py`.',
    ],
    prevent: 'Тяжёлую разовую работу уносят с сервера магазина: на другую машину и к копии базы. Перезагрузка тоже помогла бы, но не сказала бы, кто виноват.',
    lesson: 'processes',
  },
  solution: ['uptime', 'free -h', 'ps aux --sort=-%mem | head -n 5', 'pkill -f report.py'],
}
