import { COMMANDS, SHOP, type Machine } from '@/core/shell'
import { procOf, tanksOf, UNSEEN, type HostPart, type PartId, type TankId } from './scene'

/** Карточка части: где она живёт на сервере и какой командой на неё смотрят. */
export interface Card {
  title: string
  about: string
  rows: [name: string, value: string][]
  commands: string[]
}

const PARTS: Record<HostPart, Card> = {
  nginx: {
    title: 'nginx, вход в магазин',
    about: 'Встречает каждого покупателя. Страницы отдаёт сам, за каталогом и заказами ходит к api.',
    rows: [['Служба', 'nginx'], ['Настройки', '/etc/nginx/sites-enabled'], ['Журналы', '/var/log/nginx']],
    commands: ['systemctl status nginx', 'sudo nginx -t', 'tail -n 5 /var/log/nginx/error.log'],
  },
  api: {
    title: 'api, программа магазина',
    about: 'Каталог, корзина и заказы. Снаружи к ней не попасть, пускает только nginx.',
    rows: [['Служба', 'shop-api'], ['Файлы', '/opt/shop'], ['Настройки', '/etc/shop/app.env'], ['Журнал', 'journalctl -u shop-api']],
    commands: ['systemctl status shop-api', 'journalctl -u shop-api -n 20', 'curl -sS http://localhost:8080/api/health'],
  },
  db: {
    title: 'База PostgreSQL',
    about: 'Здесь лежат товары и заказы. Остальное можно поставить заново, а это нельзя.',
    rows: [['Служба', 'postgresql'], ['Данные', '/var/lib/postgresql/16/main'], ['Журнал', 'journalctl -u postgresql']],
    commands: ['systemctl status postgresql', 'journalctl -u postgresql -n 10'],
  },
}

/** Команда docker для этого пользователя: не в группе docker - только через sudo. */
const dockerFor = (m: Machine) => (m.user === 'root' || m.users[m.user]?.groups.includes('docker') ? 'docker' : 'sudo docker')

/** Сколько занято: то же число, что на картинке. */
const filled = (m: Machine, id: TankId, hidden: boolean): [string, string] => {
  const { percent, text } = tanksOf(m, hidden).find((tank) => tank.id === id)!
  return ['Занято', percent === null ? UNSEEN : `${percent} %, ${text}`]
}

/** hidden - идёт поломка: показываем только то, что не меняется, без живых чисел. */
export function cardOf(m: Machine, id: PartId, hidden: boolean): Card {
  if (id === 'client') {
    // Сертификата ещё нет - на 443 никто не ждёт, и совет про https привёл бы к отказу. Во время поломки об этом молчим.
    const scheme = hidden || m.procs.some((proc) => proc.ports.some(({ port }) => port === 443)) ? 'https' : 'http'
    return {
      title: 'Покупатель',
      about: 'Его браузер далеко отсюда. Проверить то же самое можно прямо с сервера, а след каждого запроса остаётся в журнале.',
      rows: [['Адрес', `${scheme}://${SHOP.domain}`], ['Домен ведёт на', SHOP.publicIp]],
      commands: [`curl -I ${scheme}://${SHOP.domain}`, 'tail -n 5 /var/log/nginx/access.log'],
    }
  }
  if (id === 'door')
    return {
      title: 'Сетевой экран',
      about: 'Решает, на какие порты пускать снаружи. Кто слушает порт внутри, ему всё равно.',
      rows: [['Программа', 'ufw'], ['Открыты порты', hidden ? UNSEEN : m.firewall.on ? [...m.firewall.allow].sort((a, b) => a - b).join(', ') : 'все, экран выключен']],
      commands: [...('ufw' in COMMANDS ? ['sudo ufw status'] : []), 'sudo ss -tlnp'],
    }
  if (id === 'disk')
    return {
      title: 'Диск',
      about: 'Сюда пишут все сразу: база, журналы, копии. Кончится место, и первой перестанет сохранять база.',
      rows: [filled(m, 'disk', hidden), ['Раздел', '/dev/sda1'], ['Обычно растёт', '/var/log, /srv/backups']],
      commands: ['df -h', 'sudo du -h --max-depth=1 /var | sort -rh'],
    }
  if (id === 'memory')
    return {
      title: 'Память',
      about: 'То, с чем программы работают прямо сейчас. Когда она кончается, сервер начинает задыхаться, а потом убивает самую прожорливую.',
      rows: [filled(m, 'memory', hidden)],
      commands: ['free -h', 'ps aux --sort=-%mem | head -n 5'],
    }
  if (id === 'cpu')
    return {
      title: 'Процессор',
      about: 'Одно ядро делает одно дело за раз. Заняты все, значит, остальные ждут очереди.',
      rows: [filled(m, 'cpu', hidden)],
      commands: ['uptime', 'ps aux --sort=-%cpu | head -n 5'],
    }
  if (id === 'docker')
    return {
      title: 'Docker',
      about: 'Запускает программы в контейнерах: у каждой свои файлы, своя сеть и свои процессы.',
      rows: [['Контейнеров', hidden ? UNSEEN : String(m.docker?.containers.length ?? 0)]],
      commands: [`${dockerFor(m)} ps -a`, `${dockerFor(m)} images`],
    }
  if (id === 'nginx' || id === 'api' || id === 'db') {
    const card = PARTS[id]
    const proc = procOf(m, id)
    const process = hidden ? UNSEEN : proc ? `PID ${proc.pid}, от имени ${proc.user}` : 'не запущен'
    const [service, ...rest] = card.rows
    return { ...card, rows: [service!, ['Процесс', process], ...rest] }
  }
  const name = id.slice('box:'.length)
  const box = m.docker?.containers.find((item) => item.name === name)
  const list = (items: string[]) => (hidden ? UNSEEN : items.join(', ') || 'нет')
  return {
    title: `Контейнер ${name}`,
    about: 'Процесс внутри виден и с самого сервера, но файлы и сеть у него свои.',
    rows: [
      ['Образ', box?.image ?? ''],
      ['Команда', hidden ? UNSEEN : box?.command || 'та, что записана в образе'],
      ['Порты', list((box?.ports ?? []).map(({ ip, host, inner }) => `${ip}:${host} → ${inner}`))],
      ['Тома', list((box?.mounts ?? []).map(({ from, to }) => `${from} → ${to}`))],
      ['Сети', list(box?.networks ?? [])],
    ],
    commands: [`${dockerFor(m)} ps -a`, `${dockerFor(m)} logs ${name}`, `${dockerFor(m)} inspect ${name}`],
  }
}
