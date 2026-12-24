import { ifaceName } from '@/core/router/edit'
import { stateBefore } from '@/core/router/presets'
import type { FilterRule, L2tpServer, PppSecret, RosVersion, WireguardIface, WireguardPeer } from '@/core/router/types'
import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { among, choose, create, defineQuest, live, look, ok, onlyIfWrong, open, say, tick, tickAll, type, typeOwn, many, type StepText } from '../engine/steps'
import type { Ctx, QuestDef, QuestStage, QuestStep } from '../engine/types'
import { addressError, TURNED } from './shared'

const WAN = 'ether1'
const FILTER = 'win:firewall/filter'
const CLIENT = `${PLAN.vpnClient}/32`
const DROP_NAME = '«drop all from WAN to router»'
/** Свой пароль тоже годится, лишь бы не короткий: дверь открыта в интернет. */
const strong = (text: string) => text.length >= 8

// ---------- разрешения в Firewall: одинаково устроены в обеих версиях ----------

interface Door {
  id: string
  title: string
  why: string
  /** Чем правило отличается от остальных; null - всё верно. */
  check: (rule: FilterRule) => string | null
  /** Шаги между Chain и In. Interface, а потом - после него. */
  fields: QuestStep[]
  after?: QuestStep[]
  open: StepText
  ok: string
  /** Как назвать правило в шаге «перетащи». */
  drag: string
}

const isUdp = (rule: FilterRule, port: string): string | null => {
  if (rule.protocol === 'tcp') return `В правиле стоит tcp, а VPN приходит по udp. Для роутера это разные двери, даже если номер порта один. Поставь Protocol: 17 (udp) и Dst. Port ${port}.`
  if (rule.protocol !== 'udp') return `В Protocol нужен 17 (udp), а в Dst. Port — ${port}. Открой правило и поправь.`
  return rule.dstPort.split(',').sort().join() === port.split(',').sort().join() ? null : `В Dst. Port стоит ${rule.dstPort || 'пустота'}, а стучаться будут на ${port}.`
}

function doorMistake(rule: FilterRule, check: Door['check']): string | typeof TURNED | null {
  if (rule.not.length > 0) return TURNED
  if (rule.chain !== 'input') return `Правило стоит в ${rule.chain}, а VPN приходит к самому роутеру: туннель заканчивается на нём. Поставь Chain: input.`
  if (rule.action !== 'accept') return `В Action стоит ${rule.action}, а пропускает только accept.`
  if (rule.srcAddress !== '') return `В Src. Address стоит ${rule.srcAddress}. Адрес у домашнего интернета меняется, и завтра Марина не войдёт. Очисти это поле.`
  if (rule.inIfaceId !== WAN) return `В In. Interface должен стоять ${PLAN.wanName}: звонят из интернета.`
  return check(rule)
}

function firewallStages(version: RosVersion, doors: Door[]): QuestStage[] {
  const before = stateBefore('vpn', version).filter
  const known = new Set(before.map((rule) => rule.id))
  const drop = before.find((rule) => rule.chain === 'input' && rule.action === 'drop' && rule.inIfaceId === WAN)!.id
  const fits = (door: Door, rule: FilterRule) => doorMistake(rule, door.check) === null
  // Готовые правила соседних этапов в расчёт не берём: иначе тренер назвал бы их ошибкой.
  const rules = doors.map((door) => among(FILTER, ({ config }) => config.filter.filter((rule) => !known.has(rule.id) && !doors.some((other) => other !== door && fits(other, rule))), (rule) => doorMistake(rule, door.check)))

  const place = ({ config }: Ctx, id: string | undefined) => config.filter.findIndex((rule) => rule.id === id)
  const above = (ctx: Ctx, index: number) => place(ctx, rules[index]!.good(ctx)?.id) < place(ctx, drop)
  const orderMistake = (ctx: Ctx): string | null => {
    if (!ctx.config.filter.some((rule) => rule.id === drop && !rule.disabled)) return `Запрет ${DROP_NAME} пропал или выключен, и к роутеру может стучаться весь интернет. Верни его кнопкой Undo.`
    return doors.every((_door, index) => above(ctx, index)) ? null : `Пока запрет ${DROP_NAME} стоит выше, он срабатывает первым, и до разрешения очередь не доходит.`
  }
  return [
    ...doors.map((door, index): QuestStage => {
      const { good, trouble } = rules[index]!
      return {
        id: `door-${door.id}`,
        title: door.title,
        why: door.why,
        goal: (ctx) => good(ctx) !== undefined,
        mistake: say(trouble),
        steps: [
          create(`${FILTER}/btn:add`, 'filter-rule', trouble, door.open),
          choose('filter-rule', 'chain', 'input', { title: 'Chain: input', text: 'input — пакеты самому роутеру. Туннель заканчивается на нём, поэтому и дверь открываем к нему, а не к камере.' }),
          ...door.fields,
          choose('filter-rule', 'inIfaceId', WAN, { title: `In. Interface: ${PLAN.wanName}`, text: 'Звонят из интернета, значит, через порт провайдера.' }),
          ...(door.after ?? []),
          choose('filter-rule', 'action', 'accept', { title: 'Action: accept', text: 'Пропустить.' }),
          ok('filter-rule', { title: 'Нажми OK', text: door.ok }),
        ],
      }
    }),
    {
      id: 'order',
      title: doors.length > 1 ? 'Поднять разрешения выше запрета' : 'Поднять разрешение выше запрета',
      why: 'Правила читаются сверху вниз, и работает первое подходящее. Новое правило встаёт в самый низ.',
      goal: (ctx) => orderMistake(ctx) === null,
      mistake: orderMistake,
      steps: doors.map((door, index): QuestStep => ({
        id: `drag-${door.id}`,
        title: `Перетащи ${door.drag} выше ${DROP_NAME}`,
        text: index === 0 ? 'Возьми строку мышкой и отпусти над запретом для input. Не перепутай: похожий запрет «drop all from WAN to LAN» стоит ниже и сторожит не роутер, а сеть за ним.' : 'И это туда же, прямо над запретом.',
        target: (s) => `${FILTER}/row:${rules[index]!.good(s)?.id ?? ''}`,
        action: { do: 'drag', before: drop },
        done: (s) => above(s, index),
      })),
    },
  ]
}

const COMPARE: QuestDef['compare'] = [
  { task: 'Где настраивать', v6: 'PPP: вкладка Secrets и кнопка L2TP Server', v7: 'WireGuard: туннель и вкладка Peers' },
  { task: 'Как роутер узнаёт своего', v6: 'Общий ключ IPsec, потом логин и пароль', v7: 'По открытому ключу его ноутбука' },
  { task: 'Что открыть в input', v6: 'udp 500,4500; ipsec-esp; udp 1701 внутри IPsec', v7: `udp ${PLAN.wireguardPort}` },
  { task: 'Программа на ноутбуке', v6: 'Уже есть в Windows', v7: 'Приложение WireGuard' },
  { task: 'Двое сотрудников из одной квартиры', v6: 'Одновременно не подключатся', v7: 'Работают оба' },
  { task: 'Кто подключён сейчас', v6: 'PPP > Active Connections', v7: 'WireGuard > Peers, колонка Last Handshake' },
]

const BETTER = [
  'Проброс порта показывает камеру всему интернету, и пароль к ней подбирают роботы. VPN показывает только дверь, а за неё пускает своих.',
  'Проброс на порт 8080 из четвёртого квеста теперь можно выключить: Марине он не нужен. Так же поступают с удалённым рабочим столом и папками, наружу их не открывают.',
  'VPN пускает человека в сеть целиком. Если ему нужна только камера, сузь дорогу правилом в forward.',
]

// ---------- v7: WireGuard ----------

const isWireguard = (iface: { kind: string }): iface is WireguardIface => iface.kind === 'wireguard'

function tunnelMistake(iface: WireguardIface): string | null {
  if (iface.privateKey !== '') return 'В Private Key что-то вписано. Чужой ключ сюда не нужен, а свой роутер придумает сам. Проще удалить этот туннель и создать заново с пустым полем.'
  if (iface.name !== PLAN.wireguardName) return `Туннель называется ${iface.name}, а дальше в квесте он ${PLAN.wireguardName}. Открой его и поправь Name.`
  return iface.listenPort === PLAN.wireguardPort ? null : `В Listen Port стоит ${iface.listenPort}, а мы договорились о порте ${PLAN.wireguardPort}: его же откроем в Firewall и впишем на ноутбуке.`
}
const tunnels = among('win:wireguard/wireguard', ({ config }) => config.ifaces.filter(isWireguard), (iface) => {
  const text = tunnelMistake(iface)
  return text && iface.privateKey !== '' ? { text, fix: 'remove' } : text
})

function peerMistake(peer: WireguardPeer, ctx: Ctx): string | null {
  if (peer.ifaceId !== tunnels.good(ctx)?.id) return `Запись относится к интерфейсу ${ifaceName(ctx.config, peer.ifaceId)}, а туннель у нас ${PLAN.wireguardName}.`
  if (peer.publicKey === PLAN.routerPublicKey) return 'В Public Key ключ самого роутера. Сюда нужен ключ с другой стороны: с ноутбука Марины.'
  if (peer.publicKey !== PLAN.workerPublicKey) return 'Public Key не совпадает с ключом на ноутбуке Марины. Одна другая буква — и роутер её не узнает. Скопируй ключ целиком.'
  const nets = peer.allowedAddress
  if (nets.includes('0.0.0.0/0')) return `Allowed Address 0.0.0.0/0 значит «за этим ключом живёт весь интернет». Второй сотрудник тогда не заработает: роутер отдаст его пакеты Марине. Впиши ${CLIENT}.`
  if (nets.some((net) => inCidr(PLAN.vpnClient, net) && net !== CLIENT)) return `Allowed Address ${nets.join(', ')} шире, чем нужно: одной Марине отдана вся сеть. У одного ноутбука один адрес: ${CLIENT}.`
  return nets.length === 1 && nets[0] === CLIENT ? null : `В Allowed Address стоит ${nets.join(', ')}, а адрес Марины в туннеле — ${CLIENT}.`
}
const peers = among('win:wireguard/peers', ({ config }) => config.wireguardPeers, peerMistake)

const wireguardStages = (): QuestStage[] => {
  const known = new Set(stateBefore('vpn', 'v7').addresses.map((item) => item.id))
  const addresses = among('win:addresses/list', ({ config }) => config.addresses.filter((item) => !known.has(item.id)), (item, ctx) =>
    addressError(item, ctx, { address: PLAN.vpnAddress, ifaceId: tunnels.good(ctx)?.id, why: 'это адрес роутера внутри туннеля' }),
  )
  const chooseTunnel = (dialogId: string, texts: StepText) => live((ctx) => tunnels.good(ctx)?.id, (id) => choose(dialogId, 'ifaceId', id, texts))
  return [
    {
      id: 'tunnel',
      title: 'Туннель на роутере',
      why: 'Туннель — это шифрованная труба через интернет. Сначала сделаем её конец на роутере: место, куда будет звонить Марина.',
      goal: (ctx) => tunnels.good(ctx) !== undefined,
      mistake: say(tunnels.trouble),
      steps: [
        create('win:wireguard/wireguard/btn:add', 'wireguard', tunnels.trouble, { title: 'Создай туннель WireGuard', text: 'WireGuard — самый простой из современных VPN: ни логинов, ни сертификатов, только ключи.', tip: 'В v6 этого пункта нет, он появился в v7.' }),
        type('wireguard', 'name', PLAN.wireguardName, { title: `Name: ${PLAN.wireguardName}`, text: 'Под этим именем туннель появится среди интерфейсов, рядом с портами и мостом.' }),
        type('wireguard', 'listenPort', PLAN.wireguardPort, { title: `Listen Port: ${PLAN.wireguardPort}`, text: 'Порт, на котором роутер ждёт звонка. Номер запомни: он понадобится в Firewall и на ноутбуке.' }),
        look('keys', 'dlg:wireguard/field:privateKey', { title: 'Private Key оставь пустым', text: 'Пару ключей роутер создаст сам. Закрытый — как ключ от замка, он не покидает роутер. Открытый — как сам замок: его можно дать кому угодно.', tip: 'Закрытый ключ не шлют в чат и не фотографируют. Просят его — значит, перепутали с открытым.' }),
        ok('wireguard', { title: 'Нажми OK', text: 'В строке появится Public Key. Его мы потом отдадим Марине.' }),
      ],
    },
    {
      id: 'address',
      title: 'Адрес роутера в туннеле',
      why: 'Внутри трубы своя маленькая сеть, отдельная от офиса и от гостей. Роутеру в ней нужен адрес.',
      goal: (ctx) => addresses.good(ctx) !== undefined,
      mistake: say(addresses.trouble),
      steps: [
        create('win:addresses/list/btn:add', 'address', addresses.trouble, { title: 'Добавь адрес', text: 'Туннель для роутера такой же интерфейс, как мост. Адрес ему дают там же: IP > Addresses.' }),
        type('address', 'address', PLAN.vpnAddress, { title: `Address: ${PLAN.vpnAddress}`, text: `Роутер будет ${PLAN.vpnGateway}, Марина — ${PLAN.vpnClient}. Из-за маски /24 роутер запомнит, что вся сеть 10.8.0 живёт в этом туннеле.`, tip: 'Не бери сеть 192.168.88 или 192.168.1. Первая уже занята офисом, а вторая часто стоит дома у самого сотрудника, и адреса перепутаются.' }),
        onlyIfWrong(type('address', 'network', '', { title: 'Очисти Network', text: 'Здесь осталась сеть от прежнего адреса. Пустое поле роутер посчитает сам.' }, (now) => now === '' || now === PLAN.vpnNetwork.split('/')[0])),
        chooseTunnel('address', { title: `Interface: ${PLAN.wireguardName}`, text: 'Адрес вешаем на туннель, а не на мост.' }),
        ok('address', { title: 'Нажми OK', text: 'Вместе с адресом появился и маршрут: для 10.8.0 дорога идёт в туннель.' }),
      ],
    },
    {
      id: 'peer',
      title: 'Пустить Марину',
      why: 'Туннель есть, но пока он никого не знает и всем молчит. Запишем в него ноутбук Марины.',
      goal: (ctx) => peers.good(ctx) !== undefined,
      mistake: say(peers.trouble),
      steps: [
        create('win:wireguard/peers/btn:add', 'wireguard-peer', peers.trouble, { title: 'Добавь запись на вкладке Peers', text: 'Peer — тот, кто на другом конце. Одно устройство — одна запись. У Марины ноутбук и телефон? Значит, две.' }),
        onlyIfWrong(chooseTunnel('wireguard-peer', { title: `Interface: ${PLAN.wireguardName}`, text: 'В какой туннель пускаем.' })),
        type('wireguard-peer', 'publicKey', PLAN.workerPublicKey, {
          title: 'Public Key: ключ с ноутбука Марины',
          text: 'Марина открывает приложение WireGuard и нажимает Ctrl+N. Приложение само создаёт пару ключей, а строку Public key она присылает тебе. В тренажёре проще нажать «Показать»: ключ впишется сам.',
          tip: 'Ключи меняются крест-накрест. У роутера записан открытый ключ Марины, у Марины — открытый ключ роутера.',
        }),
        many('wireguard-peer', 'allowedAddress', [CLIENT], {
          title: `Allowed Address: ${CLIENT}`,
          text: 'Адрес Марины внутри туннеля. /32 — ровно один адрес. По нему роутер решает, за чьим ключом этот адрес живёт и в чей туннель класть ответ.',
          tip: '0.0.0.0/0 здесь ставить нельзя, хотя в чужих инструкциях оно встречается. Это строка для ноутбука, а не для роутера.',
        }),
        ok('wireguard-peer', { title: 'Нажми OK', text: 'Endpoint оставляем пустым: звонит Марина, а не роутер. Последнее, что мешает, — Firewall.' }),
      ],
    },
    ...firewallStages('v7', [
      {
        id: 'wireguard',
        title: 'Открыть дверь в Firewall',
        why: `Марина стучится на белый адрес роутера, а там запрет ${DROP_NAME}. Нужно разрешение ровно для одного порта.`,
        check: (rule) => isUdp(rule, PLAN.wireguardPort),
        open: { title: 'Создай правило в Filter Rules', text: 'IP > Firewall, вкладка Filter Rules, синий плюс.' },
        fields: [
          choose('filter-rule', 'protocol', 'udp', { title: 'Protocol: 17 (udp)', text: 'WireGuard ходит только по udp.', tip: 'Рука сама тянется к tcp, как в пробросе порта. С tcp правило не сработает ни разу.' }),
          type('filter-rule', 'dstPort', PLAN.wireguardPort, { title: `Dst. Port: ${PLAN.wireguardPort}`, text: 'Тот самый Listen Port.' }),
        ],
        ok: 'Чужим этот порт ничего не выдаст: пока ключ незнакомый, WireGuard молчит, будто здесь никого нет.',
        drag: `разрешение udp ${PLAN.wireguardPort}`,
      },
    ]),
    {
      id: 'laptop',
      title: 'Проверить и настроить ноутбук',
      why: 'На роутере всё готово. Осталось понять, что вписать у Марины и как увидеть, что туннель жив.',
      steps: [
        look('public', (s) => `win:wireguard/wireguard/row:${tunnels.good(s)?.id ?? ''}`, { title: 'Возьми Public Key роутера', text: 'Колонка Public Key в этой строке. Этот ключ Марина впишет у себя. Отправлять его можно хоть почтой: сам по себе он ничего не открывает.' }),
        look('interface', (s) => `win:wireguard/wireguard/row:${tunnels.good(s)?.id ?? ''}`, {
          title: 'На ноутбуке: часть [Interface]',
          text: `Это про сам ноутбук. PrivateKey приложение уже создало, его не трогают. Дописывают одну строку: Address = ${PLAN.vpnClient}/24.`,
        }),
        look('peer', (s) => `win:wireguard/peers/row:${peers.good(s)?.id ?? ''}`, {
          title: 'На ноутбуке: часть [Peer]',
          text: `Это про роутер. PublicKey — ключ роутера. Endpoint = ${PLAN.wanAddress}:${PLAN.wireguardPort}, белый адрес и порт. AllowedIPs = ${PLAN.lanNetwork}, ${PLAN.vpnNetwork}: в туннель пойдёт только офис, а кино Марина смотрит через свой интернет.`,
          tip: 'Ещё одна полезная строка: PersistentKeepalive = 25. Раз в 25 секунд ноутбук напоминает о себе, и домашний роутер Марины не забывает про соединение.',
        }),
        look('handshake', (s) => `win:wireguard/peers/row:${peers.good(s)?.id ?? ''}`, {
          title: 'Найди Last Handshake',
          text: 'Марина нажала Activate, и в строке побежало время с последнего рукопожатия. Пока через туннель что-то идёт, оно обновляется примерно раз в две минуты.',
          tip: 'Стоит 00:00:00 — рукопожатия не было ни разу. Проверяй по порядку: правило в input, порт, ключи, адрес роутера. Буква R у wireguard1 о Марине ничего не говорит.',
        }),
      ],
    },
  ]
}

// ---------- v6: L2TP/IPsec ----------

function secretMistake(item: PppSecret): string | null {
  if (item.name !== PLAN.vpnUser) return `Логин называется ${item.name}, а Марина будет входить как ${PLAN.vpnUser}.`
  if (!strong(item.password)) return 'Пароль пустой или короткий. Дверь открыта в интернет, и подбирать его будут роботы: нужно хотя бы 8 символов, лучше больше.'
  if (item.service !== 'l2tp') return `В Service стоит ${item.service}. Логин нужен только для L2TP: выбери l2tp.`
  if (item.localAddress === PLAN.vpnClient && item.remoteAddress === PLAN.vpnGateway) return `Адреса перепутаны местами: Local — это роутер, ${PLAN.vpnGateway}, а Remote — Марина, ${PLAN.vpnClient}.`
  if (item.localAddress !== PLAN.vpnGateway) return `В Local Address нужен адрес роутера в туннеле: ${PLAN.vpnGateway}.`
  if (inCidr(item.remoteAddress, PLAN.lanNetwork)) return `Remote Address ${item.remoteAddress} из офисной сети. Камера решит, что Марина сидит рядом, и ответ до неё не дойдёт. Впиши ${PLAN.vpnClient}.`
  if (item.remoteAddress !== PLAN.vpnClient) return `В Remote Address нужен адрес Марины в туннеле: ${PLAN.vpnClient}.`
  return item.profile === 'default-encryption' ? null : 'Выбери Profile: default-encryption. В нём включено шифрование внутри PPP, а в простом default — нет.'
}
const secrets = among('win:ppp/secrets', ({ config }) => config.pppSecrets, secretMistake)

const onlyMschap2 = ({ authentication }: L2tpServer) => authentication.length === 1 && authentication[0] === 'mschap2'
const serverReady = (server: L2tpServer) => server.enabled && server.useIpsec === 'required' && strong(server.ipsecSecret) && onlyMschap2(server) && server.defaultProfile === 'default-encryption'
function serverMistake({ config: { l2tpServer: server } }: Ctx): string | null {
  const untouched = !server.enabled && server.useIpsec === 'no' && server.ipsecSecret === ''
  if (untouched || serverReady(server)) return null
  const again = 'Открой L2TP Server ещё раз'
  if (server.useIpsec === 'yes') return `Use IPsec стоит yes, а это «можно и без шифрования»: роутер примет того, кто пришёл с открытым L2TP. ${again} и выбери required.`
  if (server.useIpsec === 'no') return `Use IPsec стоит no: пароль и всё остальное поедет через интернет открытым. ${again} и выбери required.`
  if (!strong(server.ipsecSecret)) return `IPsec Secret пустой или короче 8 символов. ${again} и впиши ключ подлиннее.`
  if (!onlyMschap2(server)) return `В Authentication должна остаться одна галочка, mschap2. ${again} и сними остальные.`
  if (!server.enabled) return `Настройки верные, но сам сервер выключен. ${again} и поставь Enabled.`
  return `В Default Profile нужен default-encryption. ${again} и поправь.`
}

const l2tpStages = (): QuestStage[] => [
  {
    id: 'secret',
    title: 'Логин для Марины',
    why: 'В v6 WireGuard нет, поэтому берём L2TP вместе с IPsec: он есть и на роутере, и в самой Windows. Начнём с логина.',
    goal: (ctx) => secrets.good(ctx) !== undefined,
    mistake: say(secrets.trouble),
    steps: [
      create('win:ppp/secrets/btn:add', 'ppp-secret', secrets.trouble, { title: 'Создай запись в Secrets', text: 'Меню PPP, вкладка Secrets. Один человек — одна запись. Тогда уволившегося можно выключить, не трогая остальных.' }),
      type('ppp-secret', 'name', PLAN.vpnUser, { title: `Name: ${PLAN.vpnUser}`, text: 'Логин. Марина введёт его в Windows.' }),
      typeOwn('ppp-secret', 'password', PLAN.vpnPassword, { title: 'Password: длинный и свой', text: 'Наш пример, но можно и другой, от 8 символов. Слова через дефис запомнить легче, чем случайные буквы.' }, strong),
      choose('ppp-secret', 'service', 'l2tp', { title: 'Service: l2tp', text: 'Логин подойдёт только к L2TP. С any он открыл бы и другие двери, если их когда-нибудь включат.' }),
      choose('ppp-secret', 'profile', 'default-encryption', { title: 'Profile: default-encryption', text: 'Готовый набор настроек, в котором включено шифрование внутри PPP.' }),
      type('ppp-secret', 'localAddress', PLAN.vpnGateway, { title: `Local Address: ${PLAN.vpnGateway}`, text: 'Адрес роутера внутри туннеля. Local — «здесь, у меня».' }),
      type('ppp-secret', 'remoteAddress', PLAN.vpnClient, {
        title: `Remote Address: ${PLAN.vpnClient}`,
        text: 'Адрес, который получит Марина. Remote — «там, на другом конце».',
        tip: 'Адрес из офисной сети 192.168.88 сюда не ставят: камера будет искать Марину в соседней комнате и не найдёт.',
      }),
      ok('ppp-secret', { title: 'Нажми OK', text: 'Логин готов, но звонить пока некуда: приёмная закрыта.' }),
    ],
  },
  {
    id: 'server',
    title: 'Включить приём звонков',
    why: 'L2TP прокладывает туннель, но сам ничего не шифрует. Шифрует IPsec, и включают их вместе, в одном окне.',
    goal: ({ config }) => serverReady(config.l2tpServer),
    mistake: serverMistake,
    steps: [
      open('win:ppp/interface/btn:l2tp-server', 'l2tp-server', { title: 'Открой L2TP Server', text: 'Кнопка на вкладке Interface, а не строка в списке: такая приёмная на роутере одна.' }),
      tick('l2tp-server', 'enabled', true, { title: 'Поставь Enabled', text: 'Включаем приём.' }),
      choose('l2tp-server', 'defaultProfile', 'default-encryption', { title: 'Default Profile: default-encryption', text: 'Тот же набор настроек, что и у логина.' }),
      tickAll('l2tp-server', 'authentication', ['mschap2'], { title: 'Authentication: только mschap2', text: 'Это способы проверить пароль. Сними три остальных: они старше и слабее, а pap и вовсе шлёт пароль открытым текстом. Windows умеет mschap2.' }),
      choose('l2tp-server', 'useIpsec', 'required', {
        title: 'Use IPsec: required',
        text: 'required — «без шифрования не пущу».',
        tip: 'yes выглядит так же надёжно, но значит «можно и без». Роутер примет и того, кто пришёл с голым L2TP.',
      }),
      typeOwn('l2tp-server', 'ipsecSecret', PLAN.ipsecSecret, { title: 'IPsec Secret: общий ключ', text: 'Один на всех сотрудников, как код от подъезда. Им начинают шифрование, а кто именно пришёл, роутер узнаёт уже по логину.' }, strong),
      ok('l2tp-server', { title: 'Нажми OK', text: 'Настройки IPsec роутер создаст сам. Старые статьи велят добавлять их руками в IP > IPsec — не надо, будут мешать друг другу.' }),
    ],
  },
  ...firewallStages('v6', [
    {
      id: 'ike',
      title: 'Дверь первая: договориться о шифре',
      why: `Марина стучится на белый адрес, а там запрет ${DROP_NAME}. Для L2TP/IPsec нужны три разрешения. Первое — чтобы стороны договорились о ключах.`,
      check: (rule) => isUdp(rule, '500,4500'),
      open: { title: 'Создай правило в Filter Rules', text: 'IP > Firewall, вкладка Filter Rules, синий плюс.' },
      fields: [
        choose('filter-rule', 'protocol', 'udp', { title: 'Protocol: 17 (udp)', text: 'Переговоры IPsec идут по udp.', tip: 'С tcp правило не сработает ни разу: это другая дверь, хоть номер и тот же.' }),
        type('filter-rule', 'dstPort', '500,4500', { title: 'Dst. Port: 500,4500', text: 'Два порта через запятую, без пробела. 500 — начало разговора. 4500 — когда между Мариной и офисом стоит её домашний роутер, то есть почти всегда.' }),
      ],
      ok: 'Договориться о ключах уже можно.',
      drag: 'udp 500,4500',
    },
    {
      id: 'esp',
      title: 'Дверь вторая: сам шифрованный груз',
      why: 'Когда о ключах договорились, данные едут отдельным протоколом ESP. Это не tcp и не udp, портов у него нет.',
      check: (rule) => (rule.protocol === 'ipsec-esp' ? null : 'В Protocol нужен 50 (ipsec-esp): в нём едет шифрованный груз. Портов у него нет.'),
      open: { title: 'Ещё одно правило', text: 'Снова синий плюс.' },
      fields: [choose('filter-rule', 'protocol', 'ipsec-esp', { title: 'Protocol: 50 (ipsec-esp)', text: 'Коробка, в которой IPsec везёт зашифрованные пакеты.', tip: 'Поля портов остались серыми. Так и должно быть.' })],
      ok: 'Осталась дверь для самого L2TP.',
      drag: 'ipsec-esp',
    },
    {
      id: 'l2tp',
      title: 'Дверь третья: L2TP, но только внутри шифра',
      why: 'Роутер расшифровал коробку, а внутри лежит пакет L2TP на порт 1701. Он тоже проходит через input, и его тоже надо пропустить.',
      check: (rule) =>
        isUdp(rule, '1701') ??
        (rule.ipsecPolicy === 'in ipsec' ? null : 'Порт 1701 открыт для всех, даже для тех, кто пришёл без шифрования. Открой правило, вкладка Advanced, и поставь IPsec Policy: in ipsec.'),
      open: { title: 'Третье правило', text: 'И последнее. В нём будет одно новое поле.' },
      fields: [
        choose('filter-rule', 'protocol', 'udp', { title: 'Protocol: 17 (udp)', text: 'L2TP ходит по udp.' }),
        type('filter-rule', 'dstPort', '1701', { title: 'Dst. Port: 1701', text: 'Порт L2TP.' }),
      ],
      after: [
        choose('filter-rule', 'ipsecPolicy', 'in ipsec', {
          title: 'IPsec Policy: in ipsec',
          text: 'Вкладка Advanced. Условие «пакет приехал внутри IPsec». Без него порт 1701 открыт любому: придут с голым L2TP, и переговоры пойдут без шифра.',
          tip: 'Это поле забывают чаще всего, потому что оно на другой вкладке и без него всё тоже работает. Просто открыто оно не только для своих.',
        }),
      ],
      ok: 'Все три разрешения есть. Осталось поставить их на место.',
      drag: 'udp 1701',
    },
  ]),
  {
    id: 'laptop',
    title: 'Проверить и настроить ноутбук',
    why: 'На роутере всё готово. Осталось понять, что ввести у Марины и где увидеть, что она вошла.',
    steps: [
      look('where', 'win:ppp/interface/btn:l2tp-server', {
        title: 'В Windows: кто и куда',
        text: `Параметры > Сеть и Интернет > VPN > Добавить VPN. Поставщик услуг VPN — Windows (встроенные). Имя подключения любое. Имя или адрес сервера — белый адрес роутера, ${PLAN.wanAddress}.`,
      }),
      look('key', 'win:ppp/interface/btn:l2tp-server', { title: 'В Windows: тип и общий ключ', text: 'Тип VPN — L2TP/IPsec с общим ключом. Общий ключ — то, что вписано на роутере в IPsec Secret.', tip: 'Если выбрать «Автоматически», Windows начнёт перебирать другие виды VPN и может ни до чего не договориться.' }),
      look('login', (s) => `win:ppp/secrets/row:${secrets.good(s)?.id ?? ''}`, { title: 'В Windows: логин и пароль', text: 'Тип данных для входа — Имя пользователя и пароль. Имя и пароль — из этой строки. Потом Сохранить и Подключиться.' }),
      look('active', 'win:ppp/active/row:l2tp', {
        title: 'Марина на линии',
        text: `Вкладка Active Connections: кто вошёл, с какого внешнего адреса и какой адрес получил, ${PLAN.vpnClient}. Encoding не пустой — значит, соединение зашифровано.`,
        tip: 'На живом роутере эту строку можно удалить красным минусом, и человека отключит. Но он тут же войдёт снова: чтобы не вошёл, выключают запись в Secrets.',
      }),
    ],
  },
]

const INTRO = `Марина работает из дома, и ей нужна картинка с камеры. В четвёртом квесте ради этого пришлось открыть порт всему интернету. Сделаем иначе: проложим от её ноутбука до роутера шифрованный туннель, и камера откроется по внутреннему адресу ${PLAN.cameraAddress}, будто Марина сидит в офисе.`

export const vpnQuest = (version: RosVersion): QuestDef =>
  defineQuest({
    id: 'vpn',
    version,
    intro: INTRO,
    stages: version === 'v7' ? wireguardStages() : l2tpStages(),
    outro: [
      ...BETTER,
      ...(version === 'v7'
        ? ['Ноутбук украли — сразу выключи его запись в Peers.', 'Нового сотрудника добавляют одной записью в Peers: его ключ и следующий адрес, 10.8.0.3/32. Туннель, адрес роутера и правило уже есть.', 'На заводских правилах роутер отвечает только списку LAN. Там камера через туннель откроется, а WinBox самого роутера — нет, пока не разрешишь его отдельно.', 'L2TP в v7 тоже есть, в том же окне PPP. Его берут, когда ставить приложение на ноутбук нельзя.']
        : ['Ноутбук украли — выключи его запись в Secrets, потом удали его строку в Active Connections: уже открытое соединение само не закроется. IPsec Secret один на всех, после кражи меняют и его.', 'Нового сотрудника добавляют одной записью в Secrets: свой логин, свой пароль и следующий адрес, 10.8.0.3. Сервер и правила уже есть.', 'Двое сотрудников из одной квартиры или гостиницы одновременно по L2TP/IPsec не подключатся. Это частая причина звонка «у меня не пускает, а у него работает».', 'Есть возможность перейти на v7 — для новых сотрудников удобнее WireGuard: один порт вместо трёх правил.']),
      'Туннелю нужен белый адрес хотя бы с одной стороны. Если у офиса он серый, Марине звонить некуда: просят белый адрес у провайдера.',
    ],
    compare: COMPARE,
  })
