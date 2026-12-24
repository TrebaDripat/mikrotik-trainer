import { MAC, PLAN } from '@/shared/net/plan'
import { FOREIGN_MAC, type Parcel, type RouterPage, type Scenario } from './types'

const PORT = 51514
const inner = { ip: PLAN.laptopAddress, port: PORT }
const outer = { ip: PLAN.wanAddress, port: PORT }
const site = { ip: PLAN.siteAddress, port: 443 }

const request = (from: Parcel['from'], to: Parcel['to']): Parcel => ({ name: 'Запрос сайту', from, to, inside: `Хочу открыть ${PLAN.siteName}` })
const response = (from: Parcel['from'], to: Parcel['to']): Parcel => ({ name: 'Ответ сайта', from, to, inside: `Страница ${PLAN.siteName}` })

const notebook = (filled: boolean, mark?: RouterPage['mark']): RouterPage => ({
  title: 'Тетрадь: чья посылка',
  tab: 'Connections',
  mark,
  rows: filled
    ? [
        { label: 'кто', value: `${inner.ip}:${PORT}` },
        { label: 'с кем', value: `${site.ip}:${site.port}` },
        { label: 'виден как', value: `${outer.ip}:${PORT}` },
      ]
    : [],
})

export const masquerade: Scenario = {
  id: 'masquerade',
  label: 'Выход в интернет',
  term: 'masquerade',
  question: 'Как серый адрес выходит в интернет',
  lesson: 'nat',
  intro: {
    what: 'NAT — подмена адреса на роутере. masquerade ставит на все посылки наружу один белый адрес, адрес роутера.',
    why: 'Белых адресов на всех не хватает, поэтому внутри у каждого серый, а в интернет весь офис выходит под одним белым.',
    without: 'Запрос уйдёт, а ответ не вернётся: на серый адрес 192.168.88.254 в интернете никто не ответит, таких миллионы.',
  },
  actors: ['laptop', 'router', 'provider', 'site'],
  steps: [
    {
      id: 'out',
      title: 'Ноутбук отправляет посылку сайту',
      path: ['laptop', 'router'],
      parcel: request({ ...inner, mac: MAC.laptop }, { ...site, mac: MAC.routerLan }),
      plain: [
        'Сайт в другой сети, поэтому посылка едет через шлюз: IP на ней сайта, а MAC роутера.',
        `Порт ${PORT} ноутбук взял наугад. По этому номеру он потом узнает свой ответ.`,
      ],
      winbox: { path: 'IP > Firewall, вкладка Connections', note: 'Здесь будет видна запись о соединении. Сейчас посылка только приехала.' },
      page: notebook(false),
    },
    {
      id: 'masquerade',
      title: 'Роутер переклеивает «От кого» на свой белый адрес',
      path: ['router'],
      continues: 'out',
      parcel: request({ ...outer, mac: MAC.laptop }, { ...site, mac: MAC.routerLan }),
      plain: [
        `Адрес ${PLAN.laptopAddress} серый. Такие же стоят в миллионах квартир, и ответ на него из интернета не дойдёт.`,
        'Роутер клеит сверху свой белый адрес, а в тетрадь пишет, чья это посылка на самом деле.',
      ],
      notes: { fromIp: 'Белый адрес роутера', fromPort: 'Обычно остаётся прежним', fromMac: 'Старый, сменится на выходе', toMac: 'Старый, сменится на выходе' },
      winbox: { path: 'IP > Firewall, вкладка NAT', note: `Правило: Chain srcnat, Out. Interface ${PLAN.wanName}, Action masquerade. Filter Rules проверили посылку раньше, ещё с серым адресом.` },
      page: notebook(true, 'written'),
    },
    {
      id: 'to-provider',
      title: 'Новый участок кабеля — новые MAC',
      path: ['router', 'provider'],
      continues: 'masquerade',
      parcel: request({ ...outer, mac: MAC.routerWan }, { ...site, mac: MAC.isp }),
      plain: [
        'MAC живёт один участок. Участок «ноутбук — роутер» кончился, начался «роутер — провайдер».',
        'IP при этом прежние. По дороге их не трогает никто, кроме NAT.',
      ],
      winbox: { path: 'Interfaces', note: `Открой ${PLAN.wanName}: поле MAC Address и есть «От кого» на этой посылке.` },
      page: notebook(true),
    },
    {
      id: 'at-site',
      title: 'Сайт видит только белый адрес роутера',
      path: ['provider', 'site'],
      continues: 'to-provider',
      parcel: request({ ...outer, mac: FOREIGN_MAC }, { ...site, mac: FOREIGN_MAC }),
      plain: [
        `Для сайта отправитель — ${PLAN.wanAddress}. Сколько за ним ноутбуков и телефонов, он не знает.`,
        'MAC здесь уже чужие: между провайдером и сайтом много участков, и на каждом они свои.',
      ],
      winbox: { path: 'IP > Addresses', note: `Белый адрес висит на ${PLAN.wanName} с флагом D: его выдал провайдер.` },
      page: notebook(true),
    },
    {
      id: 'answer',
      title: 'Ответ приходит на белый адрес роутера',
      path: ['site', 'provider', 'router'],
      parcel: response({ ...site, mac: MAC.isp }, { ...outer, mac: MAC.routerWan }),
      plain: [
        `Сайт отвечает туда, откуда пришла посылка: ${PLAN.wanAddress}, порт ${PORT}.`,
        'Роутер сам ничего не заказывал. Чтобы понять, чей это ответ, он открывает тетрадь.',
      ],
      winbox: { path: 'IP > Firewall, вкладка Connections', note: 'Та самая тетрадь: все соединения, которые сейчас идут через роутер.' },
      page: notebook(true),
    },
    {
      id: 'restore',
      title: 'Роутер возвращает на наклейку серый адрес',
      path: ['router'],
      continues: 'answer',
      parcel: response({ ...site, mac: MAC.isp }, { ...inner, mac: MAC.routerWan }),
      plain: [
        `Порт ${PORT} в тетради записан за ноутбуком. Роутер клеит в «Кому» его адрес.`,
        'Отдельное правило для ответов не нужно, хватает этой записи.',
      ],
      notes: { toIp: 'Ноутбук, адрес из тетради', toPort: 'По нему и нашли строчку', fromMac: 'Старый, сменится на выходе', toMac: 'Старый, сменится на выходе' },
      winbox: { path: 'IP > Firewall, вкладка NAT', note: 'Правило для обратной дороги искать не надо: его нет, и это нормально.' },
      page: notebook(true, 'found'),
    },
    {
      id: 'home',
      title: 'Ответ у ноутбука, и о подмене он не знает',
      path: ['router', 'laptop'],
      continues: 'restore',
      parcel: response({ ...site, mac: MAC.routerLan }, { ...inner, mac: MAC.laptop }),
      plain: [
        'Ноутбук писал сайту и видит ответ от сайта, будто роутера и не было.',
        'MAC менялись на каждом участке, а IP — только на NAT: один раз туда и один раз обратно.',
      ],
      winbox: { path: 'IP > Firewall, вкладка NAT', note: 'Счётчик Packets у правила растёт на единицу за соединение, а не за каждую посылку.' },
      page: notebook(true),
    },
  ],
}
