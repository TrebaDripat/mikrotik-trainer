import { MAC, PLAN } from '@/shared/net/plan'
import type { PageRow, RouterPage, Scenario, Side } from './types'

const QUESTION = `Какой адрес у ${PLAN.siteName}?`
const ANSWER = `${PLAN.siteName} — это ${PLAN.siteAddress}`

const laptop: Side = { ip: PLAN.laptopAddress, port: 52011, mac: MAC.laptop }
const camera: Side = { ip: PLAN.cameraAddress, port: 47210, mac: MAC.camera }
const router: Side = { ip: PLAN.lanGateway, port: 53, mac: MAC.routerLan }
/** Свой вопрос роутер задаёт с внешней стороны и со своего порта: это другая посылка. */
const routerAsks: Side = { ip: PLAN.wanAddress, port: 40853, mac: MAC.routerWan }
const nameServer: Side = { ip: PLAN.ispDns, port: 53, mac: MAC.isp }

const answer: PageRow = { label: PLAN.siteName, value: PLAN.siteAddress }

const cache = (filled: boolean, mark?: RouterPage['mark']): RouterPage => ({
  title: 'Кэш: какие имена уже знаю',
  tab: 'Cache',
  mark,
  rows: filled ? [answer] : [],
})

export const dns: Scenario = {
  id: 'dns',
  label: 'DNS',
  question: 'Как имя сайта становится адресом',
  lesson: 'dns',
  intro: {
    what: 'DNS — телефонная книга интернета. Даёшь имя сайта, получаешь его IP-адрес.',
    why: 'Людям проще помнить имена, а посылки умеют ехать только по числам. К тому же сайт может переехать, и книга просто покажет новый адрес.',
    without: 'Интернет работает, ping по адресу идёт, а ни один сайт по имени не открывается. Самая обманчивая поломка в офисе.',
  },
  actors: ['laptop', 'camera', 'router', 'provider'],
  steps: [
    {
      id: 'ask',
      title: `Ноутбук спрашивает роутер, где ${PLAN.siteName}`,
      path: ['laptop', 'router'],
      parcel: { name: 'DNS-вопрос', from: laptop, to: router, inside: QUESTION },
      plain: [
        'На посылке пишут адрес, а не имя. Значит, сначала адрес надо узнать.',
        `Кого спрашивать, подсказал DHCP: DNS ${PLAN.lanGateway}, то есть сам роутер.`,
      ],
      winbox: { path: 'IP > DNS', note: 'Галочка Allow Remote Requests. Без неё роутер на такие вопросы не отвечает.' },
      page: cache(false),
    },
    {
      id: 'upstream',
      title: 'Роутер не знает и сам спрашивает провайдера',
      path: ['router', 'provider'],
      parcel: { name: 'DNS-вопрос', from: routerAsks, to: nameServer, inside: QUESTION },
      plain: [
        'Это новая посылка, а не переклеенная старая. Отправитель теперь роутер, про ноутбук в ней ни слова.',
        'Адрес сервера имён роутер получил от провайдера вместе со своим белым адресом.',
      ],
      notes: { toMac: 'У провайдера шлюз и сервер имён — одно устройство' },
      winbox: { path: 'IP > DNS', note: 'Строка Dynamic Servers: серверы имён, которые выдал провайдер.' },
      page: cache(false),
    },
    {
      id: 'answer',
      title: `Сервер имён отвечает: ${PLAN.siteAddress}`,
      path: ['provider', 'router'],
      parcel: { name: 'DNS-ответ', from: nameServer, to: routerAsks, inside: ANSWER },
      plain: [
        'Ответ пришёл на белый адрес роутера, ведь спрашивал он.',
        'Прежде чем передать его дальше, роутер делает запись для себя. Эта тетрадь называется кэш.',
      ],
      winbox: { path: 'IP > DNS, кнопка Cache', note: 'Здесь видно всё, что роутер уже запомнил.' },
      page: cache(true, 'written'),
    },
    {
      id: 'pass',
      title: 'Роутер передаёт ответ ноутбуку',
      path: ['router', 'laptop'],
      parcel: { name: 'DNS-ответ', from: router, to: laptop, inside: ANSWER },
      plain: [
        `Ноутбук спрашивал ${PLAN.lanGateway}, от него и получил ответ. О сервере провайдера он не знает.`,
        'Адрес сайта теперь есть, и можно открывать страницу.',
      ],
      winbox: { path: 'IP > DHCP Server, вкладка Networks', note: 'Поле DNS Servers: кого спрашивать, ноутбуку говорят здесь.' },
      page: cache(true),
      laptop: { knows: answer },
    },
    {
      id: 'again',
      title: 'Камера задаёт тот же вопрос',
      path: ['camera', 'router'],
      parcel: { name: 'DNS-вопрос', from: camera, to: router, inside: QUESTION },
      plain: [
        'Вопрос второй раз тот же, только от другого устройства.',
        'Роутер сначала смотрит в кэш, а там уже лежит готовая строчка.',
      ],
      winbox: { path: 'IP > DNS, кнопка Cache', note: `Найди строку ${PLAN.siteName}: рядом с именем стоит адрес.` },
      page: cache(true, 'found'),
      laptop: { knows: answer },
    },
    {
      id: 'cached',
      title: 'Роутер отвечает сам, из кэша',
      path: ['router', 'camera'],
      parcel: { name: 'DNS-ответ', from: router, to: camera, inside: ANSWER },
      plain: [
        'Провайдера никто не беспокоил, поэтому ответ пришёл быстрее.',
        'Запись живёт не вечно, у неё есть срок. Когда он выйдет, роутер спросит заново.',
      ],
      winbox: { path: 'IP > DNS, кнопка Cache', note: 'Кэш один на всю сеть: спросил кто-то один, а пользуются все.' },
      page: cache(true),
      laptop: { knows: answer },
    },
  ],
}
