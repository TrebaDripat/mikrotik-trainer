import { MAC, PLAN } from '@/shared/net/plan'
import type { DhcpReply, RouterPage, Scenario, Side, Step } from './types'

const newcomer: Side = { ip: '0.0.0.0', port: 68, mac: MAC.laptop }
const everyone: Side = { ip: '255.255.255.255', port: 67, mac: MAC.broadcast }
const server: Side = { ip: PLAN.lanGateway, port: 67, mac: MAC.routerLan }

/** Куда роутер шлёт Offer и Acknowledge: по RFC 2131 решает флаг broadcast в запросе клиента. */
const client: Record<DhcpReply, Side> = {
  all: { ip: '255.255.255.255', port: 68, mac: MAC.broadcast },
  personal: { ip: PLAN.laptopAddress, port: 68, mac: MAC.laptop },
}

const leases = (status?: 'offered' | 'bound', mark?: RouterPage['mark']): RouterPage => ({
  title: 'Кому какой адрес выдан',
  tab: 'Leases',
  mark,
  rows: status
    ? [
        { label: 'кому', value: MAC.laptop },
        { label: 'адрес', value: PLAN.laptopAddress },
        { label: 'статус', value: status },
      ]
    : [],
})

const buildSteps = (reply: DhcpReply): Step[] => [
  {
    id: 'discover',
    title: 'Discover: ноутбук кричит на всю сеть',
    path: ['laptop', 'router'],
    shout: true,
    parcel: { name: 'Discover', from: newcomer, to: everyone, inside: 'Есть тут DHCP-сервер? Мне нужен адрес' },
    plain: [
      'Ноутбук только что включили в сеть. Своего адреса у него нет, поэтому в «От кого» стоит 0.0.0.0.',
      'Кто здесь раздаёт адреса, он не знает и кричит всем сразу. Камера слышит и молчит: это не её работа.',
    ],
    notes: { fromMac: 'Ноутбук, есть с завода' },
    winbox: { path: 'IP > DHCP Server', note: 'Сервер должен стоять на том мосту, куда включён ноутбук. Иначе крик никто не услышит.' },
    page: leases(),
    laptop: { ip: '0.0.0.0' },
  },
  {
    id: 'offer',
    title: `Offer: роутер предлагает адрес ${PLAN.laptopAddress}`,
    path: ['router', 'laptop'],
    shout: reply === 'all',
    parcel: { name: 'Offer', from: server, to: client[reply], inside: `Могу дать ${PLAN.laptopAddress}. Подойдёт?` },
    plain: [
      'Роутер взял свободный адрес с конца списка: RouterOS обычно так и делает.',
      reply === 'all'
        ? 'У ноутбука ещё нет адреса, поэтому ответ тоже летит всем. Свою посылку он узнаёт по MAC, который записан внутри.'
        : 'IP у ноутбука ещё нет, зато его MAC стоял на прошлой посылке. По нему роутер и отдаёт ответ лично, камера ничего не получает.',
    ],
    notes: reply === 'personal' ? { toIp: 'Ноутбук, ещё не принял' } : undefined,
    winbox: { path: 'IP > DHCP Server, вкладка Leases', note: 'Появилась строка со статусом offered: предложено, ждём согласия.' },
    page: leases('offered', 'written'),
    laptop: { ip: '0.0.0.0' },
  },
  {
    id: 'request',
    title: 'Request: ноутбук вслух соглашается',
    path: ['laptop', 'router'],
    shout: true,
    parcel: { name: 'Request', from: newcomer, to: everyone, inside: `Беру ${PLAN.laptopAddress} у сервера ${PLAN.lanGateway}` },
    plain: [
      'Адрес пока только обещан, поэтому в «От кого» всё ещё 0.0.0.0.',
      'Кричит всем он не зря. Если DHCP-серверов несколько, остальные услышат, что выбрали не их, и уберут свои предложения.',
    ],
    winbox: { path: 'IP > DHCP Server, вкладка Leases', note: 'Строка пока offered. Если она так и висит, значит, ноутбук не получает или не принимает Offer.' },
    page: leases('offered'),
    laptop: { ip: '0.0.0.0' },
  },
  {
    id: 'acknowledge',
    title: 'Acknowledge: адрес закреплён за ноутбуком',
    path: ['router', 'laptop'],
    shout: reply === 'all',
    parcel: { name: 'Acknowledge', from: server, to: client[reply], inside: `Адрес ${PLAN.laptopAddress} твой. Маска /24, шлюз и DNS ${PLAN.lanGateway}` },
    plain: [
      'Адрес теперь есть, но не навсегда, а в аренду. Когда пройдёт половина срока, ноутбук сам попросит её продлить.',
      'В той же посылке приехали маска, шлюз и DNS. Без шлюза не выйти из своей сети, без DNS не открыть сайт по имени.',
    ],
    notes: reply === 'personal' ? { toIp: 'Уже адрес ноутбука' } : undefined,
    winbox: { path: 'IP > DHCP Server, вкладка Leases', note: 'Статус сменился на bound. Шлюз и DNS для клиентов лежат рядом, на вкладке Networks.' },
    page: leases('bound', 'written'),
    laptop: { ip: PLAN.laptopAddress, knows: { label: 'шлюз и DNS', value: PLAN.lanGateway } },
  },
]

export const dhcp: Scenario = {
  id: 'dhcp',
  label: 'DHCP',
  question: 'Откуда у ноутбука берётся адрес',
  lesson: 'dhcp',
  intro: {
    what: 'DHCP — раздача адресов. Устройство включилось, крикнуло «дайте адрес» и получило IP, маску, шлюз и сервер имён.',
    why: 'Чтобы не ходить с бумажкой к каждому ноутбуку и телефону и не следить, у кого какой номер занят.',
    without: 'Каждому устройству адрес пришлось бы вписывать руками. Ошибся в одной цифре — нет сети, повторил чужой — нет сети у двоих.',
  },
  actors: ['laptop', 'camera', 'router'],
  steps: buildSteps('all'),
  fork: {
    label: 'Ответ роутера',
    note: 'Решает флажок в запросе ноутбука. В учебниках рисуют «всем», но современные устройства чаще получают ответ лично.',
    options: [
      { value: 'all', label: 'всем', steps: buildSteps('all') },
      { value: 'personal', label: 'лично ноутбуку', steps: buildSteps('personal') },
    ],
  },
}
