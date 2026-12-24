import { PLAN } from '@/shared/net/plan'
import { WRONG_GATEWAY, type CheckId, type FaultId, type LabSettings, type LabStep, type NodeId, type StopReason } from '../logic/faults'

export interface FaultText {
  /** Надпись на переключателе. */
  tab: string
  headline: string
  /** Что именно сломано, одной фразой. */
  broken: string
  plain: string
  fix: string[]
}

export const FAULT_TEXT: Record<FaultId, FaultText> = {
  none: {
    tab: 'Всё исправно',
    headline: 'Всё исправно: пакет доходит и возвращается с ответом',
    broken: 'Запомни, как выглядит здоровая сеть, и сломай что-нибудь одно.',
    plain: 'Пакет идёт от узла к узлу, как посылка по цепочке курьеров. Где цепочка порвана, там он и останется. Найди это место — и найдёшь поломку.',
    fix: [],
  },
  gateway: {
    tab: 'Перепутан шлюз',
    headline: 'Перепутан шлюз: пакет не вышел из компьютера',
    broken: `В настройках компьютера шлюз ${WRONG_GATEWAY}, а роутер живёт на ${PLAN.lanGateway}.`,
    plain: 'Шлюз — это роутер, который выносит пакеты из комнаты наружу. Компьютеру назвали не тот адрес, и отдать пакет некому. Соседей по комнате он при этом видит.',
    fix: [
      `На компьютере открой свойства IPv4: «Основной шлюз» должен быть ${PLAN.lanGateway}.`,
      'Если адреса раздаёт роутер: IP > DHCP Server, вкладка Networks, поле Gateway.',
      'Переподключи кабель, чтобы компьютер получил настройки заново.',
    ],
  },
  dns: {
    tab: 'Не указан DNS',
    headline: 'Не указан DNS: ping по адресу идёт, а сайт не открывается',
    broken: 'В настройках компьютера поле DNS пустое.',
    plain: 'Интернет работает. Пропала только записная книжка: компьютер знает имя сайта, но не знает его адреса и спросить не у кого.',
    fix: [
      `На компьютере в свойствах IPv4 впиши DNS-сервер ${PLAN.lanGateway}.`,
      'Если адреса раздаёт роутер: IP > DHCP Server, вкладка Networks, поле DNS Servers. Потом переподключи кабель, чтобы компьютер получил настройки заново.',
      'Проверь IP > DNS: без галочки Allow Remote Requests роутер на такие вопросы не отвечает.',
    ],
  },
  vlan: {
    tab: 'Перепутан Tagged/Untagged',
    headline: 'Перепутан Tagged/Untagged: порт отправил пакет не в тот VLAN',
    broken: 'Порт компьютера стоит в Tagged, а PVID у него остался 1. Нужны Untagged и PVID 10.',
    plain: 'Обычный компьютер не клеит наклеек и не понимает чужих. Пакету без наклейки порт клеит свою, по полю PVID. Там осталась 1, и пакет уехал во VLAN 1, где роутера нет.',
    fix: [
      'Bridge, вкладка VLANs: в строке с VLAN IDs 10 перенеси порт компьютера из Tagged в Untagged.',
      'Bridge, вкладка Ports: открой этот порт и на вкладке VLAN поставь PVID 10.',
    ],
  },
  firewall: {
    tab: 'Firewall блокирует',
    headline: 'Firewall блокирует: пакет выброшен на выходе из сети',
    broken: 'Кто-то добавил правило drop в цепочку forward.',
    plain: 'Firewall — охранник на выходе. Он ничего не объясняет, просто не пускает. Поэтому на экране тишина.',
    fix: [
      'IP > Firewall, вкладка Filter Rules: ищи правило drop в цепочке forward.',
      'Запусти ping и смотри на столбец Packets: у виновного правила он растёт.',
      'Выключи правило красным крестиком или подними разрешающее правило выше него.',
    ],
  },
}

/** Кто остановил пакет и почему. */
export const STOP_TEXT: Record<StopReason, { who: string; why: string }> = {
  'no-gateway': { who: 'Остановил компьютер', why: `Шлюз ${WRONG_GATEWAY} молчит, отдать пакет некому.` },
  'no-dns': { who: 'Остановил компьютер', why: `Имя ${PLAN.siteName} есть, адреса нет, и спросить не у кого.` },
  'wrong-vlan': { who: 'Порт отправил не туда', why: 'Порт наклеил VLAN 1 по своему PVID, а роутер ждёт в VLAN 10.' },
  dropped: { who: 'Остановил Firewall', why: 'Правило drop в цепочке forward молча выбросило пакет.' },
}

export const CHECK_TEXT: Record<CheckId, { button: string; target: string; done: string }> = {
  ping: { button: `ping ${PLAN.publicDns}`, target: PLAN.publicDns, done: 'ответ вернулся' },
  site: { button: `Открыть ${PLAN.siteName}`, target: PLAN.siteName, done: 'страница открылась' },
}

/** Надпись на летящем пакете. */
export function cargoText(check: CheckId, cargo: LabStep['cargo']): string {
  if (cargo === 'dhcp') return 'дайте адрес'
  if (cargo === 'question') return 'какой адрес?'
  if (cargo === 'address') return PLAN.siteAddress
  if (cargo === 'reply') return 'ответ'
  return check === 'ping' ? 'ping' : 'запрос сайта'
}

export interface ScreenText {
  ok: boolean
  /** Что видно в браузере. */
  browser?: string
  /** Точный текст Windows: ping по адресу или ping по имени. */
  windows: string[]
  meaning: string
}

const PINGING = `Pinging ${PLAN.siteName} [${PLAN.siteAddress}] with 32 bytes of data:`
const NO_NAME = `Ping request could not find host ${PLAN.siteName}. Please check the name and try again.`
const PING_OK = `Reply from ${PLAN.publicDns}: bytes=32 time=14ms TTL=117`
const NO_GATEWAY = `Reply from ${PLAN.laptopAddress}: Destination host unreachable.`
const NO_PAGE = 'страница не открылась'

export const SCREEN: Record<FaultId, Record<CheckId, ScreenText>> = {
  none: {
    ping: { ok: true, windows: [PING_OK], meaning: 'Ответ пришёл: дорога в интернет целая.' },
    site: { ok: true, browser: 'страница открылась', windows: [PINGING, `Reply from ${PLAN.siteAddress}: bytes=32 time=21ms TTL=52`], meaning: 'Имя превратилось в адрес, и сайт ответил.' },
  },
  gateway: {
    ping: { ok: false, windows: [NO_GATEWAY], meaning: 'Это ответил твой же компьютер: до шлюза он не достучался.' },
    site: { ok: false, browser: NO_PAGE, windows: [PINGING, NO_GATEWAY], meaning: 'Имя нашлось, адрес стоит в скобках. А дороги к нему нет.' },
  },
  dns: {
    ping: { ok: true, windows: [PING_OK], meaning: 'Интернет есть: по адресу всё идёт.' },
    site: { ok: false, browser: NO_PAGE, windows: [NO_NAME], meaning: 'Windows не смогла узнать адрес по имени.' },
  },
  vlan: {
    ping: { ok: false, windows: ['PING: transmit failed. General failure.'], meaning: 'Просьба выдать адрес потерялась, и компьютер взял заглушку 169.254.x.x. Шлюза у него нет, поэтому сам ping даже не вышел из компьютера.' },
    site: { ok: false, browser: NO_PAGE, windows: [NO_NAME], meaning: 'Похоже на DNS, но здесь не идёт и ping. Значит, искать надо раньше, в кабеле и порту.' },
  },
  firewall: {
    ping: { ok: false, windows: ['Request timed out.'], meaning: 'Тишина: пакет ушёл, ответа нет.' },
    site: { ok: false, browser: NO_PAGE, windows: [PINGING, 'Request timed out.'], meaning: 'Имя нашлось: роутер ответил сам. А запрос к сайту выброшен.' },
  },
}

export interface NodeLine {
  label?: string
  value: string
  bad: boolean
}

export interface NodeText {
  id: NodeId
  name: string
  lines: NodeLine[]
}

/** Подписи узлов: настройка, из-за которой пакет встанет, видна прямо на узле. */
export function nodeTexts(settings: LabSettings): NodeText[] {
  const tagged = settings.port === 'tagged'
  const dropping = settings.forward === 'drop'
  return [
    {
      id: 'pc',
      name: 'Компьютер',
      lines: [
        { label: 'Адрес', value: tagged ? '169.254.x.x' : PLAN.laptopAddress, bad: tagged },
        { label: 'Шлюз', value: tagged ? 'нет' : settings.gateway, bad: settings.gateway !== PLAN.lanGateway },
        { label: 'DNS', value: tagged ? 'нет' : (settings.dns ?? 'не указан'), bad: !settings.dns },
      ],
    },
    { id: 'port', name: 'Порт свитча', lines: [{ label: 'VLAN 10', value: tagged ? 'Tagged' : 'Untagged', bad: tagged }, { label: 'PVID', value: tagged ? '1' : '10', bad: tagged }] },
    { id: 'router', name: 'Роутер', lines: [{ label: 'Шлюз', value: PLAN.lanGateway, bad: false }] },
    { id: 'firewall', name: 'Firewall', lines: [{ label: 'forward', value: dropping ? 'drop' : 'accept', bad: dropping }] },
    { id: 'isp', name: 'Провайдер', lines: [{ value: PLAN.ispGateway, bad: false }] },
    { id: 'target', name: 'Интернет', lines: [] },
  ]
}
