import { ifaceById, ifaceName } from '@/core/router/edit'
import type { RosVersion } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { among, choose, create, defineQuest, live, look, ok, onlyIfWrong, openByRow, say, some, tick, type, type FindTrouble, type StepText } from '../engine/steps'
import type { Ctx, QuestDef, QuestStage, QuestStep } from '../engine/types'
import { addressError } from './shared'

const LAN_START = PLAN.lanNetwork.split('/')[0]!

const lanBridge = ({ config }: Ctx) => config.ifaces.find((iface) => iface.kind === 'bridge' && iface.name === PLAN.bridgeName)
const wanClient = ({ config }: Ctx) => config.dhcpClients.find((client) => client.ifaceId === 'ether1')
const inLan = (ctx: Ctx, ifaceId: string) => some(ctx.config.bridgePorts, (port) => port.ifaceId === ifaceId && !port.disabled && port.bridgeId === lanBridge(ctx)?.id)
const addresses = among('win:addresses/list', ({ config }) => config.addresses, (item, ctx) =>
  addressError(item, ctx, { address: PLAN.lanAddress, ifaceId: lanBridge(ctx)?.id, why: 'порты собраны в мост, и говорит с сетью теперь он' }),
)

// ---------- что могло пойти не так ----------

const OPEN = 'Открой запись двойным щелчком'
const ENABLE = 'Выдели запись и нажми синюю галочку.'

const nameMistake = ({ config }: Ctx): string | null =>
  some(config.ifaces, (iface) => iface.name === PLAN.wanName && iface.id !== 'ether1')
    ? `Имя ${PLAN.wanName} досталось другому интерфейсу, а провайдер воткнут в ether1. Дай тому интерфейсу прежнее имя, потом переименуй ether1.`
    : null

const wanInBridge: FindTrouble = ({ config }) => {
  const port = config.bridgePorts.find((item) => item.ifaceId === 'ether1' && !item.disabled)
  const text = `Порт провайдера ${PLAN.wanName} попал в мост. Домашняя сеть склеилась с сетью провайдера, и свой адрес роутер не получит. Выдели эту строку в Bridge > Ports и нажми красный минус.`
  return port ? { text, list: 'win:bridge/ports', id: port.id, fix: 'remove' } : null
}

const bridgeTrouble: FindTrouble = (ctx) => {
  const bridge = lanBridge(ctx) ?? ctx.config.ifaces.find((iface) => iface.kind === 'bridge')
  if (!bridge) return null
  const at = { list: 'win:bridge/bridge', id: bridge.id }
  if (bridge.name !== PLAN.bridgeName) return { ...at, fix: 'open', text: `Мост есть, но называется ${bridge.name}. ${OPEN} и впиши в Name ${PLAN.bridgeName}.` }
  return bridge.disabled ? { ...at, fix: 'enable', text: `Мост ${PLAN.bridgeName} выключен. ${ENABLE}` } : null
}

const portTrouble = (ifaceId: string): FindTrouble => (ctx) => {
  const port = ctx.config.bridgePorts.find((item) => item.ifaceId === ifaceId)
  if (!port) return wanInBridge(ctx)
  const at = { list: 'win:bridge/ports', id: port.id }
  if (port.bridgeId === lanBridge(ctx)?.id) return port.disabled ? { ...at, fix: 'enable', text: `Порт ${ifaceId} в мосту, но его запись выключена. ${ENABLE}` } : null
  const where = ifaceById(ctx.config, port.bridgeId) ? 'записан не в тот мост' : 'записан в мост, которого уже нет, поэтому строка красная'
  return { ...at, fix: 'open', text: `Порт ${ifaceId} ${where}. ${OPEN} и выбери Bridge: ${PLAN.bridgeName}.` }
}

const wanTrouble: FindTrouble = (ctx) => {
  const right = wanClient(ctx)
  const client = right ?? ctx.config.dhcpClients[0]
  if (!client) return wanInBridge(ctx)
  const at = { list: 'win:dhcp-client/client', id: client.id, fix: 'open' as const }
  if (!right) return { ...at, text: `DHCP Client просит адрес на ${ifaceName(ctx.config, client.ifaceId)}, а провайдер воткнут в ${PLAN.wanName}. Здесь ему никто не ответит. ${OPEN} и смени Interface.` }
  if (right.disabled) return { ...at, fix: 'enable', text: `DHCP Client есть, но он выключен. ${ENABLE}` }
  if (ifaceById(ctx.config, 'ether1')?.disabled) return { list: 'win:interfaces/interface', id: 'ether1', fix: 'enable', text: `Порт ${PLAN.wanName} выключен. ${ENABLE}` }
  return wanInBridge(ctx) ?? { ...at, text: `Адрес роутер получил, а дорогу в интернет или сервер имён — нет. ${OPEN}: Use Peer DNS с галочкой, Add Default Route — yes.` }
}

// ---------- шаги ----------

/** Мост могли удалить и создать заново, поэтому его id спрашиваем у роутера, а не пишем в шаге. */
const chooseLanBridge = (dialogId: string, key: string, texts: StepText): QuestStep => live((ctx) => lanBridge(ctx)?.id, (id) => choose(dialogId, key, id, texts))

/** Порты 3–5 похожи на первый, поэтому коротко: плюс, порт, OK. */
const nextPort = (ifaceId: string, why: string, result: string, tip?: string): QuestStage => ({
  id: `port-${ifaceId}`,
  title: `Включить ${ifaceId} в мост`,
  why,
  goal: (ctx) => inLan(ctx, ifaceId),
  mistake: say(portTrouble(ifaceId)),
  steps: [
    create('win:bridge/ports/btn:add', 'bridge-port', portTrouble(ifaceId), { title: `Ещё один порт: ${ifaceId}`, text: 'Снова синий плюс на вкладке Ports.' }),
    onlyIfWrong(chooseLanBridge('bridge-port', 'bridgeId', { title: `Bridge: ${PLAN.bridgeName}`, text: 'Все порты дома живут в одном мосту.' })),
    choose('bridge-port', 'ifaceId', ifaceId, { title: `Interface: ${ifaceId}`, text: 'Меняется только гнездо, мост тот же.', tip }),
    ok('bridge-port', { title: 'Нажми OK', text: result }),
  ],
})

export const baseQuest = (version: RosVersion): QuestDef =>
  defineQuest({
    id: 'base',
    version,
    intro: 'Роутер сброшен и совсем пустой: ни адресов, ни правил. Подключим его к провайдеру, а порты 2–5 соберём в одну домашнюю сеть. В конце роутер сам выйдет в интернет. На живом роутере кабель провайдера втыкай последним: сначала пароль для admin в System > Users и правила Firewall из квеста 4.',
    stages: [
      {
        id: 'wan-name',
        title: 'Подписать порт провайдера',
        why: 'В ether1 воткнут кабель провайдера. На работу имя не влияет, зато потом в каждом правиле видно, где интернет, а где дом.',
        goal: ({ config }) => ifaceName(config, 'ether1') === PLAN.wanName,
        mistake: nameMistake,
        steps: [
          openByRow('win:interfaces/interface/row:ether1', 'ether', 'ether1', {
            title: 'Открой ether1 двойным щелчком',
            text: 'Interfaces — список всех гнёзд роутера и его виртуальных интерфейсов. ether1 — первое гнездо.',
            tip: 'Буква R слева — running: на том конце кабеля кто-то есть.',
          }),
          type('ether', 'name', PLAN.wanName, {
            title: `Name: ${PLAN.wanName}`,
            text: 'WAN — сторона интернета, LAN — сторона дома. Номер порта в имени оставляем, чтобы не искать гнездо на корпусе.',
          }),
          ok('ether', { title: 'Нажми OK', text: 'Новое имя сразу появится везде, где этот порт упомянут.' }),
        ],
      },
      {
        id: 'bridge',
        title: 'Создать мост',
        why: 'Мост — это сетевой удлинитель: всё, что в него воткнуто, оказывается в одной сети и видит друг друга.',
        goal: (ctx) => lanBridge(ctx)?.disabled === false,
        mistake: say(bridgeTrouble),
        steps: [
          create('win:bridge/bridge/btn:add', 'bridge', bridgeTrouble, {
            title: 'Создай мост',
            text: 'Сейчас каждый порт роутера сам по себе, как отдельные розетки в стене. Мост — колодка, в которую мы их соберём.',
          }),
          type('bridge', 'name', PLAN.bridgeName, {
            title: `Name: ${PLAN.bridgeName}`,
            text: 'WinBox предлагает bridge1, но через полгода по такому имени ничего не вспомнишь.',
            tip: 'Остальное не трогай. На вкладке STP уже стоит RSTP: если кто-то случайно соединит два порта одним кабелем, мост отключит лишний путь.',
          }),
          ok('bridge', { title: 'Нажми OK', text: 'Мост появится в списке. Пока он пустой: в него ничего не воткнуто.' }),
        ],
      },
      {
        id: 'port-ether2',
        title: 'Включить ether2 в мост',
        why: 'Теперь воткнём в удлинитель порты. Первый — ether2, в нём ноутбук.',
        goal: (ctx) => inLan(ctx, 'ether2'),
        mistake: say(portTrouble('ether2')),
        steps: [
          create('win:bridge/ports/btn:add', 'bridge-port', portTrouble('ether2'), { title: 'Добавь порт в мост', text: 'Вкладка Ports — это список «какое гнездо в каком мосту». Одна запись — одно гнездо.' }),
          choose('bridge-port', 'ifaceId', 'ether2', {
            title: 'Interface: ether2',
            text: 'Какое гнездо отдаём мосту.',
            tip: `${PLAN.wanName} в мост не добавляют: он смотрит на улицу. Иначе домашняя сеть склеится с сетью провайдера, и роутер перестанет быть границей между ними.`,
          }),
          chooseLanBridge('bridge-port', 'bridgeId', { title: `Bridge: ${PLAN.bridgeName}`, text: 'В какой мост включаем. Он у нас один, выбирать не из чего.' }),
          ok('bridge-port', { title: 'Нажми OK', text: 'Порт стал частью моста. В окне Interfaces у него появится буква S — slave, «отдан мосту».', tip: 'На живом роутере WinBox в этот момент может отключиться: ты ведь подключён через этот же порт. Это не поломка. Подожди немного и зайди снова: вкладка Neighbors, щелчок по MAC Address.' }),
        ],
      },
      nextPort('ether3', 'В ether3 воткнута камера.', 'Камера и ноутбук теперь в одной сети.'),
      nextPort('ether4', 'ether4 пустой, но включить его стоит сразу: воткнёшь кабель — и устройство уже в сети.', 'Осталось одно гнездо.', 'В списке у него появится буква I — inactive: кабеля нет. Это не ошибка.'),
      nextPort('ether5', 'Последний, тоже пустой.', `Порты 2–5 собраны. Снаружи остался только ${PLAN.wanName}.`),
      {
        id: 'address',
        title: 'Дать роутеру адрес',
        why: 'Устройствам нужен кто-то, через кого ходить в интернет. Этот адрес станет для них шлюзом — дверью наружу.',
        goal: (ctx) => addresses.good(ctx) !== undefined,
        mistake: say(addresses.trouble),
        steps: [
          create('win:addresses/list/btn:add', 'address', addresses.trouble, { title: 'Добавь адрес', text: 'IP > Addresses — это адреса самого роутера, а не устройств в сети.' }),
          type('address', 'address', PLAN.lanAddress, {
            title: `Address: ${PLAN.lanAddress}`,
            text: '/24 значит, что первые три числа у всех соседей одинаковые, а последнее у каждого своё, от 1 до 254. Себе роутер берёт единицу.',
            tip: 'Частая ошибка — забыть /24. Роутер молча запишет /32: сеть из одного адреса, соседей в ней нет.',
          }),
          onlyIfWrong(type('address', 'network', '', { title: 'Очисти Network', text: 'Здесь осталась сеть от прежнего адреса. Пустое поле роутер посчитает сам.' }, (now) => now === '' || now === LAN_START)),
          chooseLanBridge('address', 'ifaceId', {
            title: `Interface: ${PLAN.bridgeName}`,
            text: 'Адрес вешаем на мост, и роутер отвечает по нему сразу на всех четырёх портах.',
            tip: 'Не на ether2: он теперь часть моста, и своего адреса ему не дают.',
          }),
          ok('address', { title: 'Нажми OK', text: `Network оставь закрытым: начало сети, ${LAN_START}, роутер посчитает сам.` }),
        ],
      },
      {
        id: 'wan',
        title: 'Получить адрес у провайдера',
        why: 'Провайдер выдаёт адрес сам, надо только попросить. Так же телефон просит адрес, когда подключается к Wi-Fi.',
        goal: ({ runtime }) => runtime.wan?.defaultRoute === true && runtime.dnsServers.length > 0,
        mistake: say(wanTrouble),
        steps: [
          create('win:dhcp-client/client/btn:add', 'dhcp-client', wanTrouble, {
            title: 'Добавь DHCP Client',
            text: 'Client — тот, кто просит адрес. Server — тот, кто раздаёт: им роутер станет в следующем квесте.',
          }),
          choose('dhcp-client', 'ifaceId', 'ether1', { title: `Interface: ${PLAN.wanName}`, text: 'Просим там, где кабель провайдера. В мосту просить не у кого: там твои же устройства.' }),
          onlyIfWrong(tick('dhcp-client', 'usePeerDns', true, { title: 'Верни галочку Use Peer DNS', text: 'Без неё роутер не узнает у провайдера адрес сервера имён.' })),
          choose('dhcp-client', 'addDefaultRoute', 'yes', {
            title: 'Add Default Route: yes',
            text: 'Вместе с адресом роутер запишет себе дорогу в интернет. Мы найдём её в последнем шаге.',
            tip: 'Use Peer DNS тоже оставь: с этой галочкой провайдер сообщит и свой сервер имён.',
          }),
          ok('dhcp-client', { title: 'Нажми OK', text: 'Роутер сразу спросит адрес у провайдера.' }),
        ],
      },
      {
        id: 'bound',
        title: 'Проверить, что адрес пришёл',
        why: 'Когда «нет интернета», начинают с этой строки.',
        steps: [
          look('see', (s) => `win:dhcp-client/client/row:${wanClient(s)?.id ?? ''}`, {
            title: 'Найди слово bound',
            text: `bound — «договорились»: провайдер выдал адрес и держит его за роутером. Сам адрес рядом, в колонке IP Address: ${PLAN.wanAddress}/${PLAN.wanPrefix}.`,
            tip: 'Если там searching..., роутер спрашивает, а ему не отвечают. Проверь кабель и тот ли выбран порт.',
          }),
        ],
      },
      {
        id: 'dns',
        title: 'Отвечать на вопросы об именах',
        why: 'DNS — телефонная книга: превращает имя сайта в адрес. Устройствам удобно спрашивать её у роутера.',
        goal: ({ config }) => config.dns.allowRemoteRequests,
        steps: [
          tick('dns', 'allowRemoteRequests', true, {
            title: 'Поставь Allow Remote Requests',
            text: 'Без этой галочки роутер узнаёт имена только для себя. С ней отвечает и другим устройствам.',
            tip: `Servers оставь пустым: сервер имён уже приехал от провайдера вместе с адресом. Он в строке Dynamic Servers: ${PLAN.ispDns}.`,
          }),
          ok('dns', {
            title: 'Нажми OK',
            text: 'Узнав адрес сайта у провайдера, роутер запомнит его и в следующий раз ответит сам.',
            tip: 'На живом роутере эта галочка без Firewall опасна: отвечать он станет всему интернету. Базовые правила разберём в квесте 4.',
          }),
        ],
      },
      {
        id: 'route',
        title: 'Найти дорогу в интернет',
        why: 'Маршрут — это указатель: пакеты в такую-то сеть отдавай такому-то соседу.',
        steps: [
          look('see', 'win:routes/routes/row:dynamic-route:default', {
            title: 'Найди строку 0.0.0.0/0',
            text: `0.0.0.0/0 значит «куда угодно»: всё, что не домашнее, роутер отдаёт соседу ${PLAN.ispGateway}, это провайдер. Строка появилась сама, вместе с адресом.`,
            tip:
              version === 'v6'
                ? 'Слева DAS: D — добавлена сама, A — работает, S — так v6 помечает маршрут от DHCP Client. В v7 на этом месте DAd.'
                : 'Слева DAd: D — добавлена сама, A — работает, d — пришла от DHCP Client. В v6 на этом месте DAS.',
          }),
        ],
      },
    ],
    outro: [
      `Мост — сетевой удлинитель: порты 2–5 теперь одна сеть, а ${PLAN.wanName} остался снаружи.`,
      'Адрес с /24 висит на мосту, а не на отдельном порту.',
      '«Нет интернета»? Сначала IP > DHCP Client и слово bound, потом IP > Routes и строка 0.0.0.0/0.',
      'Роутер уже в интернете, а ноутбук ещё нет: ему никто не выдал адрес. Этим займётся DHCP-сервер в следующем квесте.',
    ],
    compare: [
      { task: 'Маршрут от провайдера', v6: 'Флаги DAS', v7: 'Флаги DAd' },
      { task: 'Маршрут в свою сеть', v6: 'Флаги DAC', v7: 'Флаги DAc' },
      { task: 'Ingress Filtering у нового моста и порта', v6: 'Галочка снята', v7: 'Галочка стоит' },
    ],
  })
