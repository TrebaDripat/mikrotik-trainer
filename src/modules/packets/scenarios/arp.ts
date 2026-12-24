import { MAC, PLAN } from '@/shared/net/plan'
import { UNKNOWN_MAC, type PageRow, type RouterPage, type Scenario, type Side } from './types'

const laptop: Side = { ip: PLAN.laptopAddress, mac: MAC.laptop }
const router: Side = { ip: PLAN.lanGateway, mac: MAC.routerLan }
const site = (mac: string): Side => ({ ip: PLAN.siteAddress, mac })

const TO_SITE = `Хочу открыть ${PLAN.siteName}`

const arpList = (known: boolean, mark?: RouterPage['mark']): RouterPage => ({
  title: 'Кто с каким MAC',
  tab: 'IP > ARP',
  mark,
  rows: known
    ? [
        { label: 'адрес', value: PLAN.laptopAddress },
        { label: 'MAC', value: MAC.laptop },
      ]
    : [],
})

const gateway: PageRow = { label: 'шлюз', value: MAC.routerLan }

export const arp: Scenario = {
  id: 'arp',
  label: 'ARP',
  question: 'Чей MAC писать на посылке',
  lesson: 'arp',
  intro: {
    what: 'ARP — вопрос соседям: «У кого такой IP? Скажи свой MAC». Ответ запоминают на пару минут.',
    why: 'Программы знают IP, а по проводу кадр идёт на MAC. Кто-то должен связать одно с другим.',
    without: 'Адрес верный, кабель целый, а отдать посылку некому: на внешнем конверте нечего написать.',
  },
  actors: ['laptop', 'camera', 'router'],
  steps: [
    {
      id: 'no-mac',
      title: 'Адрес сайта есть, а MAC для посылки нет',
      path: ['laptop'],
      parcel: { name: 'Запрос сайту', from: laptop, to: site(UNKNOWN_MAC), inside: TO_SITE },
      plain: [
        'По кабелю посылку передают из рук в руки по MAC. Одного IP мало.',
        `Сайт ${PLAN.siteAddress} не из сети 192.168.88.x, значит, нести посылку будет шлюз. Его IP ноутбук узнал от DHCP, а MAC пока нет.`,
      ],
      winbox: { path: 'IP > DHCP Server, вкладка Networks', note: 'Поле Gateway: отсюда ноутбук и узнал адрес шлюза.' },
      page: arpList(false),
    },
    {
      id: 'who-has',
      title: `Вопрос всем: у кого адрес ${PLAN.lanGateway}`,
      path: ['laptop', 'router'],
      shout: true,
      parcel: { name: 'ARP-вопрос', from: laptop, to: { ip: PLAN.lanGateway, mac: MAC.broadcast }, inside: `Кто тут ${PLAN.lanGateway}? Скажи свой MAC` },
      plain: [
        'Спросить лично нельзя: для этого нужен тот самый MAC. Поэтому вопрос летит всем.',
        'Камера видит, что спрашивают не её адрес, и выбрасывает копию. Дальше роутера крик не выходит.',
      ],
      notes: { toIp: 'Кого ищут' },
      winbox: { path: 'IP > ARP', note: 'Из вопроса роутер узнал MAC ноутбука и записал его себе.' },
      page: arpList(true, 'written'),
    },
    {
      id: 'reply',
      title: 'Ответ лично ноутбуку: это я, вот мой MAC',
      path: ['router', 'laptop'],
      parcel: { name: 'ARP-ответ', from: router, to: laptop, inside: `${PLAN.lanGateway} — это я, мой MAC ${MAC.routerLan}` },
      plain: [
        'Отвечает только хозяин адреса и только тому, кто спросил. Кричать уже незачем.',
        'Ноутбук записывает пару «IP и MAC» к себе в таблицу и какое-то время больше не спрашивает.',
      ],
      winbox: { path: 'IP > ARP', note: 'Здесь таблица самого роутера. У ноутбука есть такая же своя.' },
      page: arpList(true),
      laptop: { knows: gateway },
    },
    {
      id: 'send',
      title: 'Посылка едет сайту, а MAC на ней роутера',
      path: ['laptop', 'router'],
      continues: 'no-mac',
      parcel: { name: 'Запрос сайту', from: laptop, to: site(MAC.routerLan), inside: TO_SITE },
      plain: [
        'Главное правило: IP говорит, куда посылка едет в итоге, а MAC — кому её отдать прямо сейчас.',
        'MAC сайта ноутбук не спрашивает никогда. Если адресат в другой сети, нужен MAC шлюза.',
      ],
      notes: { toMac: 'Роутер, а не сайт' },
      winbox: { path: 'IP > ARP', note: 'Записи здесь появляются сами, руками вписывать ничего не нужно.' },
      page: arpList(true),
      laptop: { knows: gateway },
    },
    {
      id: 'neighbour',
      title: 'Если адресат в своей сети, шлюз не нужен',
      path: ['laptop', 'camera'],
      parcel: { name: 'Запрос камере', from: laptop, to: { ip: PLAN.cameraAddress, mac: MAC.camera }, inside: 'Покажи картинку' },
      plain: [
        `Адрес ${PLAN.cameraAddress} из той же сети. Ноутбук точно так же спросил MAC, но уже у самой камеры.`,
        'Теперь и IP, и MAC её. Порты роутера пропускают посылку насквозь и ничего на ней не меняют.',
      ],
      winbox: { path: 'Bridge, вкладка Ports', note: 'Порты ноутбука и камеры в одном мосту, поэтому соседи видят друг друга напрямую.' },
      page: arpList(true),
      laptop: { knows: { label: 'камера', value: MAC.camera } },
    },
  ],
}
