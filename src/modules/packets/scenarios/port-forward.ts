import { MAC, PLAN } from '@/shared/net/plan'
import { FOREIGN_MAC, type Parcel, type RouterPage, type Scenario } from './types'

const phone = { ip: PLAN.outsideAddress, port: 40000 }
const door = { ip: PLAN.wanAddress, port: Number(PLAN.forwardOuterPort) }
const camera = { ip: PLAN.cameraAddress, port: Number(PLAN.forwardInnerPort) }

const request = (from: Parcel['from'], to: Parcel['to']): Parcel => ({ name: 'Запрос камере', from, to, inside: 'Покажи картинку с камеры' })
const response = (from: Parcel['from'], to: Parcel['to']): Parcel => ({ name: 'Ответ камеры', from, to, inside: 'Вот картинка' })

const text = (side: { ip: string; port: number }) => `${side.ip}:${side.port}`

const notebook = (filled: boolean, mark?: RouterPage['mark']): RouterPage => ({
  title: 'Тетрадь: кому отдал',
  tab: 'Connections',
  mark,
  rows: filled
    ? [
        { label: 'кто', value: text(phone) },
        { label: 'стучался', value: text(door) },
        { label: 'отдали', value: text(camera) },
      ]
    : [],
})

const filterRule: RouterPage = {
  title: 'Правило в Chain forward',
  tab: 'Filter Rules',
  mark: 'matched',
  rows: [
    { label: 'Dst. Address', value: PLAN.cameraAddress },
    { label: 'Protocol', value: '6 (tcp)' },
    { label: 'Dst. Port', value: PLAN.forwardInnerPort },
    { label: 'In. Interface', value: PLAN.wanName },
    { label: 'Action', value: 'accept' },
  ],
}

const STALE_MAC = 'Старый, сменится на выходе'

export const portForward: Scenario = {
  id: 'port-forward',
  label: 'Проброс порта',
  term: 'dst-nat',
  question: 'Как попасть на камеру из интернета',
  lesson: 'port-forward',
  intro: {
    what: 'Проброс порта — правило на роутере: «кто стучится на этот номер двери, того веди к камере».',
    why: 'Снаружи виден только роутер. Чтобы дойти до устройства за ним, роутеру нужно сказать, кому отдавать такие посылки.',
    without: 'Стук снаружи упирается в роутер: он сам ничего не ждал и кому отдать, не знает.',
  },
  actors: ['camera', 'router', 'provider', 'phone'],
  steps: [
    {
      id: 'knock',
      title: `Телефон стучится на белый адрес, порт ${door.port}`,
      path: ['phone', 'provider', 'router'],
      parcel: request({ ...phone, mac: MAC.isp }, { ...door, mac: MAC.routerWan }),
      plain: [
        'Камера спрятана за роутером: её серый адрес из интернета не виден. Зато виден белый адрес роутера.',
        `Порт — это номер двери. Дверь ${door.port} мы открыли снаружи как раз для камеры.`,
      ],
      winbox: { path: 'IP > Addresses', note: `Белый адрес на ${PLAN.wanName}: его и вписывают в телефон вместе с портом.` },
      page: notebook(false),
    },
    {
      id: 'dst-nat',
      title: 'Роутер переклеивает «Кому» на адрес камеры',
      path: ['router'],
      continues: 'knock',
      parcel: request({ ...phone, mac: MAC.isp }, { ...camera, mac: MAC.routerWan }),
      plain: [
        `Правило говорит: всё, что пришло на порт ${door.port}, отдай камере на порт ${camera.port}.`,
        '«От кого» роутер не трогает: камера увидит адрес, с которым телефон вышел в интернет. У мобильного оператора он обычно общий на многих.',
      ],
      notes: { toIp: 'Камера, адрес из правила', toPort: 'Порт камеры, из правила', fromMac: STALE_MAC, toMac: STALE_MAC },
      winbox: { path: 'IP > Firewall, вкладка NAT', note: `Chain dstnat, Protocol 6 (tcp), Dst. Port ${door.port}, In. Interface ${PLAN.wanName}, Action dst-nat, To Addresses ${camera.ip}, To Ports ${camera.port}.` },
      page: notebook(true, 'written'),
    },
    {
      id: 'filter',
      title: `Filter Rules проверяет посылку и видит уже порт ${camera.port}`,
      path: ['router'],
      continues: 'dst-nat',
      stamp: { text: 'accept', tone: 'ok' },
      parcel: request({ ...phone, mac: MAC.isp }, { ...camera, mac: MAC.routerWan }),
      plain: [
        `Получателя роутер меняет до фильтра. Порт ${door.port} фильтр не увидит никогда, только ${camera.ip} и порт ${camera.port}.`,
        `Поэтому в разрешающем правиле пиши ${camera.port}. С ${door.port} оно не сработает.`,
      ],
      notes: { toIp: 'Это Dst. Address', toPort: 'Это Dst. Port', fromMac: STALE_MAC, toMac: STALE_MAC },
      winbox: { path: 'IP > Firewall, вкладка Filter Rules', note: 'На заводских настройках проброшенное пропускают и без отдельного правила.' },
      page: filterRule,
    },
    {
      id: 'to-camera',
      title: 'Посылка доходит до камеры',
      path: ['router', 'camera'],
      continues: 'filter',
      parcel: request({ ...phone, mac: MAC.routerLan }, { ...camera, mac: MAC.camera }),
      plain: [
        `Для камеры это обычный гость на порт ${camera.port}. Про ${door.port} и белый адрес она ничего не знает.`,
        'MAC снова новые: последний участок идёт от роутера к камере.',
      ],
      winbox: { path: 'IP > DHCP Server, вкладка Leases', note: 'Закрепи адрес камеры кнопкой Make Static. Сменится адрес — проброс уйдёт в пустоту.' },
      page: notebook(true),
    },
    {
      id: 'reply',
      title: 'Камера отвечает через свой шлюз',
      path: ['camera', 'router'],
      parcel: response({ ...camera, mac: MAC.camera }, { ...phone, mac: MAC.routerLan }),
      plain: [
        'Телефон в другой сети, значит, ответ камера несёт шлюзу, то есть роутеру.',
        `Частая ловушка: в камере не указан шлюз ${PLAN.lanGateway}. Тогда ответ никуда не уйдёт, и кажется, что сломан проброс.`,
      ],
      winbox: { path: 'IP > DHCP Server, вкладка Networks', note: 'Поле Gateway: если камера берёт адрес сама, шлюз приходит отсюда.' },
      page: notebook(true),
    },
    {
      id: 'restore',
      title: `Роутер возвращает свой адрес и порт ${door.port}`,
      path: ['router'],
      continues: 'reply',
      parcel: response({ ...door, mac: MAC.camera }, { ...phone, mac: MAC.routerLan }),
      plain: [
        `Телефон ждёт ответа от ${text(door)}. Посылку от ${camera.ip} он бы выбросил как чужую.`,
        'Роутер находит строчку в тетради и клеит всё обратно.',
      ],
      notes: { fromIp: 'Снова адрес роутера', fromPort: 'Порт, куда стучались', fromMac: STALE_MAC, toMac: STALE_MAC },
      winbox: { path: 'IP > Firewall, вкладка Connections', note: `Строка с портом ${door.port} в Dst. Address и есть эта запись.` },
      page: notebook(true, 'found'),
    },
    {
      id: 'seen',
      title: 'Телефон открывает камеру',
      path: ['router', 'provider', 'phone'],
      continues: 'restore',
      parcel: response({ ...door, mac: FOREIGN_MAC }, { ...phone, mac: FOREIGN_MAC }),
      plain: [
        'Ответ пришёл оттуда, куда стучались. О камере за белым адресом телефон не знает.',
        'Дверь открыта всем, а не только тебе. Поставь на камеру свой пароль вместо заводского.',
      ],
      winbox: { path: 'IP > Firewall, вкладка NAT', note: 'Проверяй через мобильный интернет: из дома адрес может не открыться.' },
      page: notebook(true),
    },
  ],
}
