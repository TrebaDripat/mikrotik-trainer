import { NGINX_SITE, restartUnit, shopServer, text, textOf, withFiles, type Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { silentFor } from '../logs'
import { CATALOG, leftOpen, ORDER, PAGE } from '../repair'

const SITE = '/etc/nginx/sites-available/shop'
const BROKEN_AGO = 52

/** Правили настройки сайта, потеряли точку с запятой и перезапустили nginx, не проверив. */
function start(): Machine {
  const shop = silentFor(shopServer(), BROKEN_AGO)
  const files = withFiles(shop, { [SITE]: text(NGINX_SITE.replace('proxy_pass http://127.0.0.1:8080;', 'proxy_pass http://127.0.0.1:8080'), { days: (BROKEN_AGO + 1) / 1440 }) })
  const { m } = restartUnit({ ...files, now: shop.now - BROKEN_AGO * 60_000 }, 'nginx')
  return { ...m, now: shop.now }
}

export const work: FixDef<Machine> = {
  id: 'site-down',
  kind: 'fix',
  start,
  known: ['Не открывается ничего: ни главная, ни каталог.', 'На сам сервер по SSH пускает сразу.', 'Новых версий сегодня не выкатывали, но утром что-то настраивали.'],
  checks: [PAGE, CATALOG, ORDER],
  careless: (state) => {
    const site = textOf(state, '/etc/nginx/sites-enabled/shop')
    if (!/^\s*proxy_set_header\s+Host\s/m.test(site)) return 'Из настроек пропала строка `proxy_set_header Host`. Теперь программа думает, что её зовут `127.0.0.1:8080`, и поставит это имя в ссылки. Верни строку.'
    return leftOpen(state)
  },
  hints: [
    '«Не удалось подключиться» — это не ошибка магазина, до него даже не дошли: на порту никого нет. Посмотри, кто слушает 80 и 443: `sudo ss -tlnp`.',
    'Встречать покупателей должен `nginx`, а он не запущен. Почему, скажет `systemctl status nginx` или `sudo nginx -t`: там есть файл и номер строки.',
    '`nginx` назвал строку, на которой споткнулся. Ошибка строкой выше: в её конце нет точки с запятой. Допиши через `sudo nano /etc/nginx/sites-available/shop`, проверь `sudo nginx -t` и запусти `sudo systemctl start nginx`.',
  ],
  debrief: {
    cause: 'В настройках сайта после `proxy_pass http://127.0.0.1:8080` пропала точка с запятой. Пока `nginx` работал, это никому не мешало: файлы он читает только при запуске. Его перезапустили, он остановился, прочитал файл с ошибкой и обратно не поднялся.',
    path: [
      'Отказ в подключении значит, что порт никто не слушает: `sudo ss -tlnp`.',
      'Порты 80 и 443 держит `nginx`. Жив ли он: `systemctl status nginx`.',
      'Причина с именем файла и строкой: `sudo nginx -t`. Строки с номерами покажет `cat -n /etc/nginx/sites-available/shop`.',
      'Дописать точку с запятой, снова `sudo nginx -t`, потом `sudo systemctl start nginx`.',
    ],
    prevent: 'Перед тем как применить настройки, их проверяют: `sudo nginx -t`. И применяют через `reload`, а не `restart`: с ошибкой в файле `reload` откажет, а сайт продолжит работать на старых настройках.',
    lesson: 'proxy',
  },
  solution: ['sudo nginx -t', "sudo sed -i 's|proxy_pass http://127.0.0.1:8080$|proxy_pass http://127.0.0.1:8080;|' /etc/nginx/sites-available/shop", 'sudo nginx -t', 'sudo systemctl start nginx'],
}
