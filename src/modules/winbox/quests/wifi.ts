import type { RosVersion, RouterConfig, WifiIface, WlanIface } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { goodKey } from '../config/wifi-common'
import { among, choose, create, defineQuest, live, look, ok, open, openByRow, press, say, some, tickAll, type, typeOwn } from '../engine/steps'
import type { Ctx, QuestDef, QuestStage, QuestStep } from '../engine/types'
import { BRIDGE, isProfile, isSecurity, ownName } from './shared'

// ---------- одинаковое в обеих версиях ----------

const isOn = (radioId: string) => ({ config }: Ctx) => some(config.ifaces, (iface) => iface.id === radioId && !iface.disabled)

function switchOn(windowId: string, tabId: string, radioId: string): QuestStage {
  const list = `win:${windowId}/${tabId}`
  return {
    id: 'on',
    title: 'Включаем радио',
    why: 'На пустом роутере Wi-Fi выключен. Это удобно: пока не всё настроено, в эфир ничего не уходит.',
    goal: isOn(radioId),
    steps: [
      press('select', `${list}/row:${radioId}`, (s) => some(s.windows, (w) => w.key === `window:${windowId}` && w.tab === tabId && w.selected === radioId), {
        title: `Выдели строку ${radioId}`,
        text: 'Кнопки над списком работают с той строкой, которая выделена.',
      }),
      press('enable', `${list}/btn:enable`, isOn(radioId), {
        title: 'Нажми синюю галочку',
        text: 'Она включает выделенную строку, а красный крестик рядом — выключает. Строка перестанет быть серой, и телефон увидит сеть в своём списке.',
        tip: `То же самое делает кнопка Enable внутри окна ${radioId}.`,
      }),
    ],
  }
}

const seePhone = (windowId: string): QuestStep =>
  look('phone', `win:${windowId}/registration/row:phone`, {
    title: 'Найди телефон в Registration',
    text: 'Здесь видно всех, кто подключён к Wi-Fi прямо сейчас. Если устройства в списке нет, дело в пароле, канале или расстоянии, а не в интернете.',
    tip: 'Сигнал считают со знаком минус, и чем ближе к нулю, тем лучше: −50 — отлично, −80 — почти ничего не слышно.',
  })

const passwordText = `Этот пароль вводят на телефоне. Нужно не меньше 8 символов: возьми ${PLAN.wifiPassword} или придумай свой.`
const ssidText = `Это имя люди увидят в списке сетей. Возьми ${PLAN.ssid} или придумай своё.`

const COMPARE: QuestDef['compare'] = [
  { task: 'Пароль', v6: 'Wireless > Security Profiles, поле WPA2 Pre-Shared Key', v7: 'WiFi > Security, поле Passphrase' },
  { task: 'Имя сети', v6: 'Wireless > WiFi Interfaces > wlan1, поле SSID', v7: 'WiFi > Configuration, поле SSID' },
  { task: 'Канал', v6: 'Wireless > WiFi Interfaces > wlan1: Band, Channel Width, Frequency', v7: 'WiFi > Channel: Frequency, Band, Width' },
  { task: 'Мост', v6: 'Bridge > Ports: порт wlan1 добавляют руками', v7: 'WiFi > Datapath, поле Bridge: порт добавится сам, с флагом D' },
  { task: 'Включить', v6: 'Wireless > WiFi Interfaces: строка wlan1 и синяя галочка', v7: 'WiFi > WiFi: строка wifi1 и синяя галочка' },
  { task: 'Гостевая сеть', v6: 'Wireless > WiFi Interfaces: плюс, пункт Virtual', v7: 'WiFi > WiFi: плюс, поле Master Interface' },
]

// ---------- v6: Wireless ----------

const profiles = among('win:wireless/security-profiles', ({ config }) => config.securityProfiles.filter((item) => item.id !== 'sec-profile:default'), (item) =>
  isProfile(item) ? null : 'Профиль есть, но защита в нём не готова. Открой его двойным щелчком: нужны Mode dynamic keys, галочка WPA2 PSK и пароль не короче 8 символов.',
)
const wlan1 = (config: RouterConfig) => config.ifaces.find((iface): iface is WlanIface => iface.id === 'wlan1' && iface.kind === 'wlan')
const isLocked = (config: RouterConfig, radio: WlanIface) => some(config.securityProfiles, (item) => item.id === radio.securityProfileId && isProfile(item))

const v6Stages: QuestStage[] = [
  {
    id: 'password',
    title: 'Сначала ключ: профиль с паролем',
    why: 'Как с дверью: сначала вытачиваем ключ, потом вешаем вывеску с именем сети. Сделаешь наоборот — дверь какое-то время простоит открытой.',
    goal: (ctx) => profiles.good(ctx) !== undefined,
    mistake: say(profiles.trouble),
    steps: [
      create('win:wireless/security-profiles/btn:add', 'security-profile', profiles.trouble, {
        title: 'Создай профиль с паролем',
        text: 'В v6 пароль живёт отдельно от самого Wi-Fi: меню Wireless, вкладка Security Profiles, синий плюс.',
        tip: 'Профиль default лучше не трогать: он сразу стоит у всех радио, и правка в нём заденет их все.',
      }),
      type('security-profile', 'name', 'home-wifi', {
        title: 'Name: home-wifi',
        text: 'Название только для тебя, телефоны его не увидят. По нему ты через минуту найдёшь этот пароль в списке.',
      }),
      choose('security-profile', 'mode', 'dynamic keys', {
        title: 'Mode: dynamic keys',
        text: 'none — это сеть без пароля. dynamic keys включает защиту: ключи шифрования роутер создаёт и меняет сам.',
        tip: 'Если на своём роутере увидишь здесь dynamic keys сразу, так и оставь.',
      }),
      tickAll('security-profile', 'authTypes', ['WPA2 PSK'], {
        title: 'Authentication Types: только WPA2 PSK',
        text: 'PSK значит «один общий пароль на всех». WPA2 понимают почти все устройства.',
        tip: 'WPA PSK без двойки — старый и слабый способ. Его добавляют, только если есть совсем древнее устройство.',
      }),
      tickAll('security-profile', 'unicastCiphers', ['aes ccm'], {
        title: 'Unicast Ciphers: aes ccm',
        text: 'Это шифр, которым закрыты данные в эфире. aes ccm уже отмечен и здесь, и в Group Ciphers. Так и надо.',
        tip: 'tkip слабее, и вместе с ним Wi-Fi работает медленнее.',
      }),
      typeOwn('security-profile', 'wpa2Key', PLAN.wifiPassword, {
        title: 'WPA2 Pre-Shared Key: пароль от Wi-Fi',
        text: passwordText,
        tip: 'Поле появляется, только когда отмечен WPA2 PSK. Не видишь его — проверь галочку.',
      }, goodKey),
      ok('security-profile', { title: 'Нажми OK', text: 'Ключ готов. Сети пока нет: профиль лежит в списке и ждёт, когда его выберут.' }),
    ],
  },
  {
    id: 'radio',
    title: 'Потом вывеска: настройки wlan1',
    why: 'Решаем, как сеть называется, на каком канале работает и каким ключом закрыта.',
    goal: ({ config }) => {
      const radio = wlan1(config)
      return radio !== undefined && radio.mode === 'ap bridge' && ownName(radio.ssid) && isLocked(config, radio)
    },
    mistake: ({ config }) => {
      const radio = wlan1(config)
      return radio?.mode === 'ap bridge' && !isLocked(config, radio) ? 'Точка доступа настроена, но пароля у неё нет. Открой wlan1 двойным щелчком и поставь Security Profile: home-wifi.' : null
    },
    steps: [
      openByRow('win:wireless/wifi-interfaces/row:wlan1', 'wlan', 'wlan1', {
        title: 'Открой wlan1 двойным щелчком',
        text: 'wlan1 — это радиомодуль роутера. Строка серая, потому что он пока выключен.',
      }),
      choose('wlan', 'mode', 'ap bridge', {
        title: 'Mode: ap bridge',
        text: 'ap — это access point, точка доступа: к ней подключаются. В режиме station роутер сам стал бы клиентом чужого Wi-Fi.',
        tip: 'Просто bridge выглядит похоже, но пускает только одно устройство.',
      }),
      choose('wlan', 'band', '2GHz-B/G/N', {
        title: 'Band: 2GHz-B/G/N',
        text: 'Диапазон 2,4 ГГц и устройства всех поколений, от старых до n. Он медленнее, зато лучше проходит через стены.',
        tip: 'Ловушка с номерами: wlan1 — обычно 2,4 ГГц, а wifi1 на новых моделях с Wi-Fi 6 — 5 ГГц. Смотри на Band, а не на цифру в имени.',
      }),
      choose('wlan', 'channelWidth', '20MHz', {
        title: 'Channel Width: 20MHz',
        text: 'На 2,4 ГГц тесно. Узкая полоса меньше цепляет соседей, и связь получается ровнее.',
      }),
      choose('wlan', 'frequency', '2437', {
        title: 'Frequency: 2437',
        text: 'Это канал 6. Друг другу не мешают только каналы 1, 6 и 11, то есть 2412, 2437 и 2462.',
        tip: 'Какой из трёх свободнее в твоём доме, покажет кнопка Freq. Usage.',
      }),
      typeOwn('wlan', 'ssid', PLAN.ssid, {
        title: 'SSID: имя сети',
        text: ssidText,
        tip: 'MikroTik — имя с завода. Оно подсказывает чужому, какой у тебя роутер, поэтому его меняют.',
      }, ownName),
      live((ctx) => profiles.good(ctx)?.id, (id) => choose('wlan', 'securityProfileId', id, {
        title: 'Security Profile: home-wifi',
        text: 'Здесь ключ встречается с дверью: говорим радио, каким паролем закрыть сеть.',
        tip: 'Забудешь это поле — останется default. На пустом роутере это сеть без пароля.',
      })),
      ok('wlan', { title: 'Нажми OK', text: 'Настройки записаны. Сеть пока не видна: радио выключено.' }),
    ],
  },
  switchOn('wireless', 'wifi-interfaces', 'wlan1'),
  {
    id: 'bridge',
    title: 'Подключаем Wi-Fi к мосту',
    why: 'Телефон уже подключается, но адреса не получает: DHCP-сервер работает на мосту, а радио пока само по себе.',
    goal: ({ config }) => some(config.bridgePorts, (port) => port.ifaceId === 'wlan1' && port.bridgeId === BRIDGE && !port.disabled),
    steps: [
      open('win:bridge/ports/btn:add', 'bridge-port', {
        title: 'Добавь порт в мост',
        text: 'Мост — это общая комната локальной сети. Провода уже внутри, теперь заводим туда Wi-Fi: Bridge, вкладка Ports, синий плюс.',
      }),
      choose('bridge-port', 'ifaceId', 'wlan1', { title: 'Interface: wlan1', text: 'Кого добавляем: радиомодуль, который только что включили.' }),
      choose('bridge-port', 'bridgeId', BRIDGE, { title: `Bridge: ${PLAN.bridgeName}`, text: 'Куда добавляем: в тот же мост, где ноутбук и камера.' }),
      ok('bridge-port', { title: 'Нажми OK', text: 'Теперь для роутера провода и Wi-Fi — одна сеть, и телефон получит адрес от того же DHCP-сервера.' }),
    ],
  },
  {
    id: 'check',
    title: 'Проверка глазами',
    why: 'Подключился ли телефон, видно по списку, а не по значку Wi-Fi.',
    steps: [seePhone('wireless')],
  },
]

// ---------- v7: WiFi ----------

const securities = among('win:wifi/security', ({ config }) => config.wifiSecurities, (item) =>
  isSecurity(item) ? null : 'Профиль Security есть, но защита в нём не готова. Открой его двойным щелчком: нужны галочки WPA2 PSK и WPA3 PSK и пароль не короче 8 символов.',
)
const channels = among('win:wifi/channel', ({ config }) => config.wifiChannels, (item) =>
  item.band.startsWith('5ghz') && item.frequency.startsWith('5') ? null : 'Профиль Channel есть, но для wifi1 он не годится: это радио на 5 ГГц. Открой профиль и поставь Frequency 5180 и Band 5ghz-ax.',
)
const datapaths = among('win:wifi/datapath', ({ config }) => config.wifiDatapaths, (item) =>
  item.bridgeId === BRIDGE && item.vlanId === null ? null : `Профиль Datapath есть, но ведёт не туда. Открой его двойным щелчком: в Bridge нужен ${PLAN.bridgeName}, а VLAN ID должен быть пустым.`,
)
/** Карточка собрана: имя, точка доступа и три готовых профиля. */
const cards = among('win:wifi/configuration', ({ config }) => config.wifiConfigurations, (item, ctx) =>
  (item.mode ?? 'ap') === 'ap' && ownName(item.ssid) && item.securityId === securities.good(ctx)?.id && item.channelId === channels.good(ctx)?.id && item.datapathId === datapaths.good(ctx)?.id
    ? null
    : 'Карточка Configuration есть, но в ней чего-то не хватает. Открой её двойным щелчком и проверь SSID и выбор на вкладках Channel, Security и Datapath.',
)
const wifi1 = (config: RouterConfig) => config.ifaces.find((iface): iface is WifiIface => iface.id === 'wifi1' && iface.kind === 'wifi')

const v7Stages: QuestStage[] = [
  {
    id: 'password',
    title: 'Security: сначала ключ',
    why: 'Как с дверью: сначала вытачиваем ключ, потом вешаем вывеску с именем сети. Тогда дверь ни минуты не простоит открытой.',
    goal: (ctx) => securities.good(ctx) !== undefined,
    mistake: say(securities.trouble),
    steps: [
      create('win:wifi/security/btn:add', 'wifi-security', securities.trouble, {
        title: 'Создай профиль Security',
        text: 'Меню WiFi, вкладка Security, синий плюс. Здесь лежат пароль и способ защиты, больше ничего.',
      }),
      type('wifi-security', 'name', 'home-sec', { title: 'Name: home-sec', text: 'Название только для тебя. По нему ты найдёшь профиль, когда будем всё собирать.' }),
      tickAll('wifi-security', 'authTypes', ['WPA2 PSK', 'WPA3 PSK'], {
        title: 'Authentication Types: WPA2 PSK и WPA3 PSK',
        text: 'Отмечаем оба. Новые телефоны войдут по WPA3, старые — по WPA2, а пароль у всех один.',
        tip: 'В меню WiFi многие поля сначала закрыты. Не видно галочек — раскрой поле стрелкой справа.',
      }),
      typeOwn('wifi-security', 'passphrase', PLAN.wifiPassword, {
        title: 'Passphrase: пароль от Wi-Fi',
        text: passwordText,
      }, goodKey),
      ok('wifi-security', { title: 'Нажми OK', text: 'Первый профиль готов. Он пока ни на что не влияет: ждёт, когда его выберут.' }),
    ],
  },
  {
    id: 'channel',
    title: 'Channel: место в эфире',
    why: 'Канал можно доверить роутеру. Но один раз полезно выбрать самому, чтобы понимать эти цифры.',
    goal: (ctx) => channels.good(ctx) !== undefined,
    mistake: say(channels.trouble),
    steps: [
      create('win:wifi/channel/btn:add', 'wifi-channel', channels.trouble, {
        title: 'Создай профиль Channel',
        text: 'Вкладка Channel, синий плюс. В v6 частоту и ширину вписывали прямо в радио, в v7 у них свой профиль.',
      }),
      type('wifi-channel', 'name', 'ch-5ghz', { title: 'Name: ch-5ghz', text: 'По такому имени сразу видно диапазон: не перепутаешь с каналом для 2,4 ГГц.' }),
      type('wifi-channel', 'frequency', '5180', {
        title: 'Frequency: 5180',
        text: 'Это канал 36 на 5 ГГц. Здесь роутеру не надо сначала слушать, нет ли рядом радара, поэтому сеть появляется сразу.',
      }),
      choose('wifi-channel', 'band', '5ghz-ax', {
        title: 'Band: 5ghz-ax',
        text: 'ax — это Wi-Fi 6. Телефоны с Wi-Fi 5 тоже подключатся: новое поколение понимает старые.',
        tip: 'Ловушка с номерами: wifi1 на моделях с Wi-Fi 6 — обычно 5 ГГц, а старый wlan1 — 2,4 ГГц. Смотри на диапазон, а не на цифру в имени.',
      }),
      choose('wifi-channel', 'width', '20/40/80mhz', {
        title: 'Width: 20/40/80mhz',
        text: 'Полоса до 80 МГц. На 5 ГГц просторнее, чем на 2,4, поэтому можно взять широкую ради скорости.',
      }),
      ok('wifi-channel', { title: 'Нажми OK', text: 'Второй профиль готов.' }),
    ],
  },
  {
    id: 'datapath',
    title: 'Datapath: в какую сеть пускать',
    why: 'Datapath решает, куда попадёт тот, кто подключился. Нам нужно в мост: там ноутбук, камера и DHCP-сервер.',
    goal: (ctx) => datapaths.good(ctx) !== undefined,
    mistake: say(datapaths.trouble),
    steps: [
      create('win:wifi/datapath/btn:add', 'wifi-datapath', datapaths.trouble, { title: 'Создай профиль Datapath', text: 'Вкладка Datapath, синий плюс. В v6 такого не было: Wi-Fi добавляли в мост руками.' }),
      type('wifi-datapath', 'name', 'dp-home', { title: 'Name: dp-home', text: 'dp — это datapath, home — домашняя сеть. Для гостей потом сделаем отдельный.' }),
      choose('wifi-datapath', 'bridgeId', BRIDGE, {
        title: `Bridge: ${PLAN.bridgeName}`,
        text: 'Это поле заменяет поход в Bridge > Ports. Радио включится, и роутер сам добавит его в мост.',
      }),
      ok('wifi-datapath', { title: 'Нажми OK', text: 'Третий профиль готов. Осталось сложить их вместе.' }),
    ],
  },
  {
    id: 'configuration',
    title: 'Собираем всё в Configuration',
    why: 'Configuration — общая карточка. Имя сети вписываем в неё, а пароль, канал и мост кладём готовыми профилями.',
    goal: (ctx) => cards.good(ctx) !== undefined,
    mistake: say(cards.trouble),
    steps: [
      create('win:wifi/configuration/btn:add', 'wifi-configuration', cards.trouble, { title: 'Создай профиль Configuration', text: 'Вкладка Configuration, синий плюс. Это четвёртый и последний профиль.' }),
      type('wifi-configuration', 'name', 'cfg-home', { title: 'Name: cfg-home', text: 'Название самой карточки. Имя сети для телефонов вписывают ниже, в SSID.' }),
      choose('wifi-configuration', 'mode', 'ap', {
        title: 'Mode: ap',
        text: 'ap — это access point, точка доступа: к ней подключаются телефоны. В режиме station роутер сам стал бы клиентом чужого Wi-Fi.',
      }),
      typeOwn('wifi-configuration', 'ssid', PLAN.ssid, { title: 'SSID: имя сети', text: ssidText }, ownName),
      choose('wifi-configuration', 'country', 'Ukraine', {
        title: 'Country: Ukraine',
        text: 'По стране роутер решает, какие каналы и какая мощность разрешены. На своём роутере ставь страну, где он стоит.',
      }),
      live((ctx) => channels.good(ctx)?.id, (id) => choose('wifi-configuration', 'channelId', id, { title: 'Channel: ch-5ghz', text: 'Кладём в карточку канал.' })),
      live((ctx) => securities.good(ctx)?.id, (id) => choose('wifi-configuration', 'securityId', id, {
        title: 'Security: home-sec',
        text: 'Кладём ключ.',
        tip: 'Самая опасная забывчивость — пропустить это поле. Сеть заработает, но без пароля.',
      })),
      live((ctx) => datapaths.good(ctx)?.id, (id) => choose('wifi-configuration', 'datapathId', id, { title: 'Datapath: dp-home', text: 'И последнее: мост, в который попадут телефоны.' })),
      ok('wifi-configuration', { title: 'Нажми OK', text: 'Карточка собрана. Осталось отдать её радио.' }),
    ],
  },
  {
    id: 'radio',
    title: 'Отдаём Configuration радио',
    why: 'Профили сами по себе ничего не меняют. Они начинают работать, когда их выбирают в радио.',
    goal: (ctx) => cards.good(ctx) !== undefined && wifi1(ctx.config)?.configurationId === cards.good(ctx)?.id,
    steps: [
      openByRow('win:wifi/wifi/row:wifi1', 'wifi-interface', 'wifi1', {
        title: 'Открой wifi1 двойным щелчком',
        text: 'wifi1 — радио на 5 ГГц, как раз под наш канал. Строка серая, потому что оно пока выключено.',
      }),
      live((ctx) => cards.good(ctx)?.id, (id) => choose('wifi-interface', 'configurationId', id, {
        title: 'Configuration: cfg-home',
        text: 'Одно поле вместо десятка: имя сети, канал, пароль и мост придут из карточки.',
        tip: 'Остальные поля оставь пустыми. Впишешь SSID прямо сюда, и он перебьёт тот, что в карточке.',
      })),
      ok('wifi-interface', { title: 'Нажми OK', text: 'Радио знает всё, что нужно, но ещё выключено.' }),
    ],
  },
  switchOn('wifi', 'wifi', 'wifi1'),
  {
    id: 'check',
    title: 'Проверка глазами',
    why: 'Смотрим два места: подключился ли телефон и попал ли Wi-Fi в мост.',
    steps: [
      seePhone('wifi'),
      look('dynamic-port', 'win:bridge/ports/row:dynamic-port:wifi1', {
        title: 'Найди wifi1 в Bridge > Ports',
        text: 'Рядом с wifi1 стоит буква D, dynamic. Руками эту строку никто не добавлял: её создал Datapath.',
        tip: 'Строку с D нельзя поправить или удалить здесь. Хочешь убрать Wi-Fi из моста — меняй Bridge в Datapath.',
      }),
    ],
  },
]

// ---------- сам квест ----------

const INTRO: Record<RosVersion, string> = {
  v6: 'Ноутбук и камера уже в сети, теперь очередь телефона. Придумаем пароль, назовём сеть, включим радио и заведём его в тот же мост, где живут провода.',
  v7: 'Цель та же, что в v6: телефон в домашней сети, по паролю. Только в v7 настройки разложены по четырём маленьким профилям: Security, Channel, Datapath и Configuration, которая собирает их вместе.',
}

const OUTRO: Record<RosVersion, string[]> = {
  v6: [
    'Пароль лежит в Security Profiles, а wlan1 только ссылается на него.',
    'Профиль default на пустом роутере — это сеть без пароля.',
    'Wi-Fi в v6 добавляют в мост руками: Bridge > Ports.',
    'Второе радио, wlan2 на 5 ГГц, настраивают так же. Профиль home-wifi подойдёт и ему.',
  ],
  v7: [
    'Пароль — в Security, канал — в Channel, мост — в Datapath, а собирает их Configuration.',
    'Для wifi2 на 2,4 ГГц нужны свой Channel и своя Configuration, а Security и Datapath подойдут те же.',
    'Поменяешь пароль в home-sec — он поменяется у всех радио, где выбран этот профиль.',
    'Флаг D в Bridge > Ports значит, что порт добавил Datapath. Вписывать его туда руками не нужно.',
  ],
}

export const wifiQuest = (version: RosVersion): QuestDef =>
  defineQuest({ id: 'wifi', version, intro: INTRO[version], stages: version === 'v6' ? v6Stages : v7Stages, outro: OUTRO[version], compare: COMPARE })
