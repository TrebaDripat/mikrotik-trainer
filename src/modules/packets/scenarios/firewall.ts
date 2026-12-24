import { MAC, PLAN } from '@/shared/net/plan'
import { FOREIGN_MAC, type Parcel, type RouterPage, type Scenario } from './types'

const PORT = 51514
const inner = { ip: PLAN.laptopAddress, port: PORT }
const outer = { ip: PLAN.wanAddress, port: PORT }
const site = { ip: PLAN.siteAddress, port: 443 }
const stranger = { ip: PLAN.outsideAddress, port: 40000 }

const request = (from: Parcel['from'], to: Parcel['to']): Parcel => ({ name: 'Запрос сайту', from, to, inside: `Хочу открыть ${PLAN.siteName}` })
const response = (from: Parcel['from'], to: Parcel['to']): Parcel => ({ name: 'Ответ сайта', from, to, inside: `Страница ${PLAN.siteName}` })

const STALE = 'Старый, сменится на выходе'

const notebook = (filled: boolean, mark?: RouterPage['mark']): RouterPage => ({
  title: 'Тетрадь: кто начал разговор',
  tab: 'Connections',
  mark,
  rows: filled
    ? [
        { label: 'начал', value: `${inner.ip}:${PORT}` },
        { label: 'с кем', value: `${site.ip}:${site.port}` },
        { label: 'виден как', value: `${outer.ip}:${PORT}` },
      ]
    : [],
})

const answersRule: RouterPage = {
  title: 'Правило в Chain forward',
  tab: 'Filter Rules',
  mark: 'matched',
  rows: [
    { label: 'Connection State', value: 'established' },
    { label: 'Action', value: 'accept' },
  ],
}

const closedDoor: RouterPage = {
  title: 'Правило в Chain input',
  tab: 'Filter Rules',
  mark: 'matched',
  rows: [
    { label: 'In. Interface', value: PLAN.wanName },
    { label: 'Connection State', value: 'new' },
    { label: 'Action', value: 'drop' },
  ],
}

export const firewall: Scenario = {
  id: 'firewall',
  label: 'Firewall',
  question: 'Как роутер отличает ответ от непрошеного гостя',
  lesson: 'connections',
  intro: {
    what: 'Firewall — список правил «кого пропустить». Главный вопрос в нём не «откуда посылка», а «мы её ждали?».',
    why: 'Ответ сайта и стук чужого приходят через один и тот же провод. Роутер отличает их по памяти: он помнит, кто начал разговор изнутри.',
    without: 'Без этой памяти пришлось бы выбирать: или впускать всех подряд, или закрыться и не получать даже ответов.',
  },
  actors: ['laptop', 'router', 'provider', 'site', 'phone'],
  steps: [
    {
      id: 'ask',
      title: 'Ноутбук сам начинает разговор',
      path: ['laptop', 'router'],
      parcel: request({ ...inner, mac: MAC.laptop }, { ...site, mac: MAC.routerLan }),
      plain: ['Первая посылка нового разговора. Для роутера её состояние — new.', 'Посылка идёт сквозь роутер, поэтому её проверяют правила цепочки forward.'],
      winbox: { path: 'IP > Firewall, вкладка Filter Rules', note: 'forward — сквозь роутер, input — к нему самому, output — от него.' },
      page: notebook(false),
    },
    {
      id: 'remember',
      title: 'Можно: разговор начали изнутри',
      path: ['router'],
      continues: 'ask',
      parcel: request({ ...outer, mac: MAC.laptop }, { ...site, mac: MAC.routerLan }),
      stamp: { text: 'new: можно', tone: 'ok' },
      plain: ['Запрета для своих нет, значит, посылку пропускают. Роутер записывает разговор в тетрадь и подменяет адрес.', 'Эта запись и решит всё, когда придёт ответ.'],
      notes: { fromIp: 'Белый адрес роутера', fromPort: 'Обычно остаётся прежним', fromMac: STALE, toMac: STALE },
      winbox: { path: 'IP > Firewall, вкладка Connections', note: 'Каждая строка — разговор, который роутер помнит. Пропала строка — ответу уже не поверят.' },
      page: notebook(true, 'written'),
    },
    {
      id: 'at-site',
      title: 'Сайт получил запрос',
      path: ['router', 'provider', 'site'],
      continues: 'remember',
      parcel: request({ ...outer, mac: FOREIGN_MAC }, { ...site, mac: FOREIGN_MAC }),
      plain: ['Снаружи виден только роутер. Кто за ним, сайт не знает.'],
      winbox: { path: 'IP > Addresses', note: `Адрес на ${PLAN.wanName}: его и видит весь интернет.` },
      page: notebook(true),
    },
    {
      id: 'answer',
      title: 'Ответ стучится снаружи',
      path: ['site', 'provider', 'router'],
      parcel: response({ ...site, mac: MAC.isp }, { ...outer, mac: MAC.routerWan }),
      plain: ['Теперь посылка пришла из интернета, как и любой чужой. По одному адресу не понять, ждали её или нет.', 'Роутер открывает тетрадь: такой разговор есть, начал его ноутбук.'],
      winbox: { path: 'IP > Firewall, вкладка Connections', note: 'Состояние ответа — established: «часть уже начатого разговора».' },
      page: notebook(true, 'found'),
    },
    {
      id: 'accept',
      title: 'Первое же правило пропускает ответы',
      path: ['router'],
      continues: 'answer',
      parcel: response({ ...site, mac: MAC.isp }, { ...inner, mac: MAC.routerWan }),
      stamp: { text: 'established: ждали', tone: 'ok' },
      plain: ['Правило «accept established, related» стоит самым первым. Под него попадает почти всё, что идёт через роутер.', 'Опусти его ниже запрета — и интернет пропадёт у всех, хотя запросы по-прежнему уходят.'],
      notes: { toIp: 'Ноутбук, адрес из тетради', toPort: 'По нему и нашли строчку', fromMac: STALE, toMac: STALE },
      winbox: { path: 'IP > Firewall, вкладка Filter Rules', note: 'Проверь порядок: ответы, потом мусор (invalid), потом свои, запрет в самом низу.' },
      page: answersRule,
    },
    {
      id: 'home',
      title: 'Страница открылась',
      path: ['router', 'laptop'],
      continues: 'accept',
      parcel: response({ ...site, mac: MAC.routerLan }, { ...inner, mac: MAC.laptop }),
      plain: ['Для ноутбука никакого Firewall не было: он спросил и получил ответ.'],
      winbox: { path: 'IP > Firewall, вкладка Filter Rules', note: 'Счётчики у этого правила на живом роутере самые большие. Если на нуле, правило стоит не там.' },
      page: notebook(true),
    },
    {
      id: 'knock',
      title: 'А это чужой: его никто не звал',
      path: ['phone', 'provider', 'router'],
      parcel: { name: 'Чужой стук', from: { ...stranger, mac: MAC.isp }, to: { ip: PLAN.wanAddress, port: 8291, mac: MAC.routerWan }, inside: 'Открой WinBox, попробую пароли' },
      plain: ['Посылка адресована самому роутеру, порт 8291 — это вход WinBox. Такие стуки идут круглые сутки: их рассылают программы, а не люди.', 'В тетради такого разговора нет. Состояние — new, вход — со стороны провайдера.'],
      winbox: { path: 'IP > Services', note: 'Здесь видно, какие двери роутера открыты. Лишние выключают, а оставшиеся прикрывает Firewall.' },
      page: notebook(false),
    },
    {
      id: 'drop',
      title: 'Запрет в конце списка: выбросить молча',
      path: ['router'],
      continues: 'knock',
      parcel: { name: 'Чужой стук', from: { ...stranger, mac: MAC.isp }, to: { ip: PLAN.wanAddress, port: 8291, mac: MAC.routerWan }, inside: 'Открой WinBox, попробую пароли' },
      stamp: { text: 'drop', tone: 'bad' },
      plain: ['Роутер не отвечает даже отказом. Для чужого по этому адресу как будто никого нет.', 'Ответы на наши запросы при этом приходят как раньше: их поймало первое правило.'],
      winbox: { path: 'IP > Firewall, вкладка Filter Rules', note: `Chain input, In. Interface ${PLAN.wanName}, Action drop, и стоит последним.` },
      page: closedDoor,
    },
  ],
}
