import type { RosVersion } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { choose, create, defineQuest, live, look, many, ok, onlyIfWrong, openByRow, press, tick, type, wizardChoose, wizardType } from '../engine/steps'
import type { QuestDef, QuestStage } from '../engine/types'
import { BRIDGE, closeSetup, nextPage, openSetup } from './shared'
import { addresses, guestPoint, isFiltering, lease, rows, sayOrTooEarly, TRUNK, VLAN, vlans, walls } from './vlan-records'
import { v6Wifi, v7Wifi } from './vlan-wifi'

/**
 * Один образ на весь квест: метка VLAN - цветная наклейка на посылке. PVID клеит её на входе,
 * Tagged выпускает посылку вместе с ней, Untagged снимает на выходе, VLAN Filtering заставляет мост всё это выполнять.
 */
const GUEST_LEASE = 'win:dhcp-server/leases/row:dynamic-lease:guest'

const table = (version: RosVersion): QuestStage => ({
  id: 'table',
  title: 'Таблица VLANs: кому какая дверь',
  why: `Здесь записано, через какие двери моста ходят посылки с наклейкой ${VLAN} и где её снимают.`,
  goal: (ctx) => rows.good(ctx) !== undefined,
  mistake: sayOrTooEarly(rows.trouble),
  steps: [
    create('win:bridge/vlans/btn:add', 'bridge-vlan', rows.trouble, { title: `Добавь запись про VLAN ${VLAN}`, text: 'Bridge, вкладка VLANs, синий плюс. Одна запись — один номер наклейки.' }),
    type('bridge-vlan', 'vlanIds', VLAN, {
      title: `VLAN IDs: ${VLAN}`,
      text: 'Номер наклейки. В справке её зовут меткой, по-английски tag. Отсюда и поля ниже: Tagged — с наклейкой, Untagged — без неё.',
    }),
    many('bridge-vlan', 'tagged', [BRIDGE, TRUNK], {
      title: `Tagged: ${PLAN.bridgeName} и ${TRUNK}`,
      text: `Отсюда посылки выходят вместе с наклейкой. ${PLAN.bridgeName} — дверь к самому роутеру: он раздаёт адреса и пускает в интернет. ${TRUNK} — про запас: воткнёшь туда вторую точку доступа, и она поймёт, где гости.`,
      tip: 'Самая частая ошибка в VLAN — забыть здесь сам мост. Wi-Fi виден, пароль подходит, а адреса гость не получает.',
    }),
    version === 'v6'
      ? live((ctx) => guestPoint(ctx)?.id, (id) => many('bridge-vlan', 'untagged', [id], {
          title: 'Untagged: wlan-guest',
          text: 'Здесь наклейку на выходе снимают. Телефон гостя её не поймёт, ему нужна обычная посылка.',
          tip: `Порт с PVID ${VLAN} мост добавил бы сюда и сам. Впишем руками, чтобы вся картина была в одной строке.`,
        }))
      : many('bridge-vlan', 'untagged', [], {
          title: 'Untagged: оставь пустым',
          text: 'Untagged — снять наклейку на выходе: это для портов, где обычные компьютеры. На входе такому порту её клеит PVID из Bridge > Ports. У нас гости приходят только по Wi-Fi, а там и то и другое делает сама точка.',
          tip: 'wifi-guest не пиши никуда: в Tagged он встанет сам, когда мост начнёт читать наклейки.',
        }),
    ok('bridge-vlan', { title: 'Нажми OK', text: 'Мост знает, кого куда пускать. Осталось встретить эти посылки у роутера.' }),
  ],
})

const router = (version: RosVersion): QuestStage[] => [
  {
    id: 'iface',
    title: 'Окошко роутера для гостей',
    why: `Мост донесёт посылку с наклейкой ${VLAN} до роутера, но принять её пока некому. Нужен ещё один интерфейс, виртуальный.`,
    goal: (ctx) => vlans.good(ctx) !== undefined,
    mistake: sayOrTooEarly(vlans.trouble),
    steps: [
      create('win:interfaces/interface/add:vlan', 'vlan', vlans.trouble, { title: 'Плюс, потом VLAN', text: 'Interfaces. У синего плюса есть список, в нём нужен пункт VLAN.' }),
      type('vlan', 'name', PLAN.guestVlanName, { title: `Name: ${PLAN.guestVlanName}`, text: 'И номер, и смысл в одном имени. Скоро ты встретишь его ещё в трёх окнах.' }),
      type('vlan', 'vlanId', VLAN, { title: `VLAN ID: ${VLAN}`, text: 'Окошко берёт только посылки с этой наклейкой, снимает её и передаёт роутеру. Остальные его не касаются.' }),
      choose('vlan', 'parentId', BRIDGE, {
        title: `Interface: ${PLAN.bridgeName}`,
        text: 'Окошко вешаем на мост: гости приходят через него.',
        tip: `WinBox подставил первый интерфейс из списка, ${PLAN.wanName}. Но там провайдер, а не гости.`,
      }),
      ok('vlan', { title: 'Нажми OK', text: `Теперь у роутера два входа: ${PLAN.bridgeName} для своих и ${PLAN.guestVlanName} для гостей.` }),
    ],
  },
  {
    id: 'address',
    title: 'Адрес роутера в гостевой сети',
    why: `Новая сеть — новые адреса: у дома ${PLAN.lanNetwork}, у гостей ${PLAN.guestNetwork}. Роутеру нужен свой и там.`,
    goal: (ctx) => addresses.good(ctx) !== undefined,
    mistake: sayOrTooEarly(addresses.trouble),
    steps: [
      create('win:addresses/list/btn:add', 'address', addresses.trouble, { title: 'Добавь адрес', text: 'IP > Addresses, синий плюс. Домашний адрес уже в списке, второй ему не помешает.' }),
      type('address', 'address', PLAN.guestAddress, { title: `Address: ${PLAN.guestAddress}`, text: 'Третье число не обязано совпадать с номером VLAN. Просто так легче запомнить.' }),
      onlyIfWrong(type('address', 'network', '', { title: 'Очисти Network', text: 'Здесь осталась сеть от прежнего адреса. Пустое поле роутер посчитает сам.' }, (now) => now === '' || `${now}/24` === PLAN.guestNetwork)),
      live((ctx) => vlans.good(ctx)?.id, (id) => choose('address', 'ifaceId', id, {
        title: `Interface: ${PLAN.guestVlanName}`,
        text: `Адрес вешаем на окошко для гостей. На ${PLAN.bridgeName} живёт домашняя сеть.`,
        tip: 'Повесишь на мост — гости останутся без шлюза: они стучатся в другую дверь.',
      })),
      ok('address', { title: 'Нажми OK', text: 'Роутер теперь стоит сразу в двух сетях.' }),
    ],
  },
  {
    id: 'dhcp',
    title: 'Раздача адресов гостям',
    why: `DHCP-сервер из второго квеста работает только на ${PLAN.bridgeName}. Гостям нужен свой.`,
    goal: lease.ready,
    mistake: sayOrTooEarly(lease.trouble),
    steps: [
      openSetup(lease.trouble, { title: 'Нажми DHCP Setup', text: 'Знакомый мастер: IP, потом DHCP Server, кнопка DHCP Setup. Почти всё он заполнит сам.' }),
      live((ctx) => vlans.good(ctx)?.id, (id) => wizardChoose('dhcp-setup', 'iface', id, {
        title: `DHCP Server Interface: ${PLAN.guestVlanName}`,
        text: 'Где раздавать: у окошка для гостей.',
        tip: `На ${PLAN.bridgeName} сервер уже есть: второй туда мастер не поставит.`,
      })),
      nextPage('iface', { title: 'Нажми Next', text: 'Мастер посмотрит, какой адрес у этого интерфейса, и подставит остальное.' }),
      nextPage('network', { title: 'Проверь сеть и нажми Next', text: `${PLAN.guestNetwork} — сеть гостей.` }),
      nextPage('gateway', { title: 'Проверь шлюз и нажми Next', text: `${PLAN.guestGateway} — тот же роутер, только со стороны гостей.` }),
      nextPage('pool', { title: 'Проверь пул и нажми Next', text: 'Оставляем всё, что предложил мастер: адреса про запас гостям ни к чему.' }),
      wizardType('dhcp-setup', 'dns', PLAN.guestGateway, { title: `DNS Servers: ${PLAN.guestGateway}`, text: 'Адреса сайтов гости тоже спрашивают у роутера, поэтому вписываем его.' }),
      nextPage('dns', { title: 'Нажми Next', text: 'Остался последний вопрос.' }),
      nextPage('lease', { title: 'Проверь Lease Time и нажми Next', text: 'Гости приходят и уходят, так что короткая аренда к месту: адреса быстро освобождаются.' }),
    ],
  },
  {
    id: 'wall',
    title: 'Гостей — в интернет, но не в дом',
    why: 'VLAN разделил сети на мосту. Но роутер стоит в обеих и сам передаёт пакеты из одной в другую. Это надо запретить.',
    goal: (ctx) => walls.good(ctx) !== undefined,
    mistake: sayOrTooEarly(walls.trouble),
    steps: [
      closeSetup({ title: 'Закрой мастер кнопкой OK', text: 'Сервер, сеть и пул для гостей созданы.' }),
      create('win:firewall/filter/btn:add', 'filter-rule', walls.trouble, { title: 'Создай правило в Filter Rules', text: 'IP > Firewall, вкладка Filter Rules, синий плюс. Chain оставь forward: гость идёт сквозь роутер, к ноутбуку или камере.' }),
      onlyIfWrong(choose('filter-rule', 'chain', 'forward', { title: 'Chain: forward', text: 'Гость идёт сквозь роутер, а не к нему самому.' })),
      live((ctx) => vlans.good(ctx)?.id, (id) => choose('filter-rule', 'inIfaceId', id, { title: `In. Interface: ${PLAN.guestVlanName}`, text: 'Откуда пришёл пакет: от гостей.' })),
      choose('filter-rule', 'outIfaceId', BRIDGE, {
        title: `Out. Interface: ${PLAN.bridgeName}`,
        text: `Куда он идёт: в домашнюю сеть. Интернет уходит через ${PLAN.wanName}, его правило не коснётся.`,
        tip: 'Оставишь поле пустым — гости не попадут и в интернет.',
      }),
      choose('filter-rule', 'action', 'drop', { title: 'Action: drop', text: 'Вкладка Action. drop — «молча выбросить».' }),
      ok('filter-rule', {
        title: 'Нажми OK',
        text: 'Правило встанет в самый низ, и здесь это не мешает: выше нет ничего, что пустило бы гостей в дом.',
        tip: 'На своём роутере проверь: если выше есть общее accept для forward, запрет надо поднять над ним.',
      }),
    ],
  },
  {
    id: 'filtering',
    title: 'Последний шаг: VLAN Filtering',
    why: `${version === 'v6' ? 'Всё готово, но мост на наклейки пока не смотрит.' : 'Пока мост наклеек не читает, посылка гостя может выйти из любого порта.'} Включаем это в конце: с дырой в таблице можно отрезать от роутера самого себя.`,
    goal: isFiltering,
    steps: [
      // В v7 наклейку клеит сама точка, поэтому гость уже в своей сети и показывать «до» нечего.
      ...(version === 'v6'
        ? [look('before', GUEST_LEASE, { title: 'Посмотри, где гость сейчас', text: 'У GUEST-PHONE адрес 192.168.88.252, домашний. PVID и таблица записаны, но без VLAN Filtering мост их не выполняет.' })]
        : []),
      press('safe-on', 'bar:safe', (s) => s.safeMode, {
        title: 'Включи Safe Mode',
        text: 'Это страховка. Если после опасной правки связь с роутером оборвётся, он сам вернёт всё как было.',
        tip: 'Иногда не сразу: если связь зависла, роутер может ждать минут десять. Не выдёргивай его из розетки.',
      }),
      openByRow(`win:bridge/bridge/row:${BRIDGE}`, 'bridge', BRIDGE, { title: `Открой ${PLAN.bridgeName} двойным щелчком`, text: 'Bridge, вкладка Bridge. Нужная галочка лежит в самом мосту, а не в его портах.' }),
      tick('bridge', 'vlanFiltering', true, {
        title: 'Поставь VLAN Filtering',
        text: 'Главный выключатель. С ним мост клеит и читает наклейки и пускает посылки только в те двери, что записаны в таблице.',
        tip: 'PVID рядом оставь 1. Домашние устройства живут без наклеек, для них ничего не изменится.',
      }),
      ok('bridge', { title: 'Нажми OK', text: 'Связь может на секунду моргнуть: мост перестраивается.' }),
    ],
  },
  {
    id: 'check',
    title: 'Проверка глазами',
    why: 'Сначала убеждаемся, что всё живо, и только потом снимаем страховку.',
    steps: [
      look('guest', GUEST_LEASE, {
        title: 'Найди гостя в Leases',
        text:
          version === 'v6'
            ? 'Теперь у GUEST-PHONE адрес 192.168.20.254: он переехал в свою сеть. В жизни телефон сделает это не сразу: проще выключить и включить на нём Wi-Fi.'
            : 'У GUEST-PHONE адрес 192.168.20.254, из гостевой сети. Значит, посылки с наклейкой 20 доходят до роутера и обратно.',
        tip: 'Адреса нет? Первым делом смотри, стоит ли сам мост в Tagged.',
      }),
      version === 'v6'
        ? look('row', (s) => `win:bridge/vlans/row:${rows.good(s)?.id ?? ''}`, {
            title: `Посмотри на строку VLAN ${VLAN}`,
            text: 'Current Tagged и Current Untagged заполняет сам роутер: это то, что работает сейчас. wlan-guest стоит в Current Untagged, значит, наклейку гостю снимают.',
            tip: 'Рядом появилась строка с буквой D и номером 1. Это дом: порты с PVID 1 мост записал туда сам.',
          })
        : look('row', (s) => `win:bridge/vlans/row:dynamic-vlan:${BRIDGE}:${guestPoint(s)?.id ?? ''}`, {
            title: 'Найди wifi-guest в таблице VLANs',
            text: 'Он сам встал в Current Tagged, в строке с буквой D. Руками мы его не вписывали: это сделал Wi-Fi по номеру из Datapath.',
          }),
      press('safe-off', 'bar:safe', (s) => !s.safeMode, {
        title: 'Выключи Safe Mode',
        text: 'Всё работает, страховка больше не нужна. Нажми Safe Mode ещё раз: кнопка отожмётся, а настройки останутся.',
        tip: 'Забудешь и закроешь WinBox — роутер решит, что связь оборвалась, и отменит всё, что ты менял со страховкой.',
      }),
    ],
  },
]

export const vlanQuest = (version: RosVersion): QuestDef =>
  defineQuest({
    id: 'vlan',
    version,
    intro: `Гостям нужен интернет, но не твоя камера. Поселим их в отдельную сеть на том же радио и в том же мосту. Чтобы посылки не перепутались, гостевые пометим цветной наклейкой с номером ${VLAN}. Это и есть VLAN.`,
    stages: [...(version === 'v6' ? v6Wifi : v7Wifi), table(version), ...router(version)],
    outro: [
      'PVID клеит наклейку на входе, Tagged выпускает посылку вместе с ней, Untagged снимает её на выходе.',
      'Гость видит Wi-Fi, но не получает адрес? Первым делом проверь, стоит ли сам мост в Tagged.',
      'VLAN Filtering включают последним и под Safe Mode.',
      'VLAN не заменяет Firewall: без правила в forward роутер сам отнёс бы гостя к камере.',
      `Сам роутер гостям пока открыт. Закрой его в цепочке input: от ${PLAN.guestVlanName} пропусти DNS (порт 53, udp и tcp) и DHCP (порт 67, udp), а ниже поставь drop.`,
      version === 'v6' ? 'Чтобы гости не видели и друг друга, сними у wlan-guest галочку Default Forward.' : 'На моделях с пакетом wifi-qcom-ac номер ставят не в Datapath, а в PVID порта, как в v6.',
    ],
    compare: [
      { task: 'Пароль гостей', v6: 'Wireless > Security Profiles', v7: 'WiFi > Security' },
      { task: 'Вторая сеть на том же радио', v6: 'Wireless > WiFi Interfaces: плюс, пункт Virtual', v7: 'WiFi > WiFi: плюс, поле Master Interface' },
      { task: 'Номер наклейки', v6: 'Bridge > Ports, порт wlan-guest, поле PVID', v7: 'WiFi > Datapath, поле VLAN ID' },
      { task: 'Гостевая точка в Bridge > VLANs', v6: 'Untagged: наклейку снимает мост', v7: 'Tagged: встаёт сама, с флагом D' },
      { task: 'Гости не видят друг друга', v6: 'wlan-guest, снять Default Forward', v7: 'WiFi > Datapath, галочка Client Isolation' },
    ],
  })
