import type { RosVersion } from '@/core/router/types'
import type { MenuItem } from '../engine/types'

/**
 * Левое меню. Порядок пунктов v6 снят со скриншотов WinBox 3 в руководстве MikroTik,
 * порядок v7 - со скриншота RouterOS 7.24 (низ списка там, где New WinBox и Exit, - из WinBox 3).
 */
const stub = (id: string, label: string, icon: MenuItem['icon'], text: string, diff?: string): MenuItem => ({ id, label, icon, stub: text, diff })
const sub = (id: string, label: string, text: string, diff?: string): MenuItem => ({ id, label, stub: text, diff })

const ipMenu = (version: RosVersion): MenuItem => {
  const v7 = version === 'v7'
  const items: (MenuItem | false)[] = [
    sub('arp', 'ARP', 'Таблица «какой IP у какого MAC». Удобно посмотреть, кого роутер видит в сети.'),
    !v7 && sub('accounting', 'Accounting', 'Старый учёт трафика по адресам. В v7 его убрали.'),
    { id: 'addresses', label: 'Addresses', opens: { window: 'addresses' } },
    sub('cloud', 'Cloud', 'Бесплатное имя вида xxxx.sn.mynetname.net, которое всегда указывает на ваш роутер. Выручает, если белый адрес меняется.'),
    { id: 'dhcp-client', label: 'DHCP Client', opens: { window: 'dhcp-client' } },
    sub('dhcp-relay', 'DHCP Relay', 'Передаёт DHCP-запросы на сервер в другой сети. Дома и в маленьком офисе не нужен.'),
    { id: 'dhcp-server', label: 'DHCP Server', opens: { window: 'dhcp-server' } },
    { id: 'dns', label: 'DNS', opens: { dialog: 'dns' } },
    { id: 'firewall', label: 'Firewall', opens: { window: 'firewall' } },
    sub('hotspot', 'Hotspot', 'Страница входа для гостей, как в кафе или гостинице.'),
    sub('ipsec', 'IPsec', 'Шифрованные туннели между офисами.'),
    sub('kid-control', 'Kid Control', 'Расписание интернета для отдельных устройств.'),
    v7 && sub('nat-pmp', 'NAT PMP', 'Программы сами просят открыть порт. То же, что UPnP, но по протоколу Apple.', 'В v6 этого пункта не было.'),
    sub('neighbors', 'Neighbors', 'Какие MikroTik видны рядом по кабелю.'),
    sub('packing', 'Packing', 'Склейка мелких пакетов на медленных каналах. Встречается редко.'),
    { id: 'pool', label: 'Pool', opens: { window: 'pool' } },
    { id: 'routes', label: 'Routes', opens: { window: 'routes' }, diff: v7 ? 'Вкладки Rules и Nexthops уехали в меню Routing, VRF — в IP > VRF. Флаги теперь вида DAd и DAc.' : undefined },
    sub('smb', 'SMB', 'Общая папка на диске роутера.'),
    sub('snmp', 'SNMP', 'Отдаёт показатели роутера системам мониторинга.'),
    sub('services', 'Services', 'Какие двери открыты в сам роутер: winbox, ssh, www, telnet. Лишние лучше выключить.'),
    sub('settings', 'Settings', 'Общие настройки IP: переадресация, фильтр обратного пути.'),
    sub('socks', 'Socks', 'Прокси SOCKS. Если он включён, а вы его не включали, роутер могли взломать.'),
    sub('tftp', 'TFTP', 'Раздача файлов для загрузки по сети.'),
    sub('traffic-flow', 'Traffic Flow', 'Статистика соединений для внешнего анализатора (NetFlow).'),
    sub('upnp', 'UPnP', 'Программы и приставки сами открывают себе порты. Удобно, но небезопасно.'),
    v7 && sub('vrf', 'VRF', 'Несколько независимых таблиц маршрутов в одном роутере.', 'В v6 это была вкладка VRF в окне IP > Routes.'),
    sub('web-proxy', 'Web Proxy', 'Старый прокси для http. На современных сайтах почти бесполезен.'),
  ]
  return { id: 'ip', label: 'IP', icon: 'ip', children: items.filter((item) => item !== false) }
}

const routing = (v7: boolean): MenuItem => ({
  id: 'routing',
  label: 'Routing',
  icon: 'routing',
  children: v7
    ? [
        sub('bgp', 'BGP', 'Обмен маршрутами между провайдерами. Дома не нужен.', 'Peers теперь называются Connection, добавились Templates и Sessions.'),
        sub('filter', 'Filters', 'Какие маршруты принимать и отдавать.', 'В v6 правило собирали из полей, в v7 его пишут одной строкой.'),
        sub('ospf', 'OSPF', 'Роутеры сами договариваются о маршрутах внутри компании.', 'Вместо Networks теперь Interface Templates.'),
        sub('rules', 'Rules', 'Правила «этот трафик веди по другой таблице маршрутов».', 'В v6 это была вкладка Rules в окне IP > Routes.'),
        sub('tables', 'Tables', 'Список таблиц маршрутов. Свою таблицу надо сначала создать здесь с галочкой FIB.', 'В v6 таблица появлялась сама, когда вы вписывали Routing Mark.'),
      ]
    : [
        sub('bgp', 'BGP', 'Обмен маршрутами между провайдерами. Дома не нужен.'),
        sub('filters', 'Filters', 'Какие маршруты принимать и отдавать.'),
        sub('ospf', 'OSPF', 'Роутеры сами договариваются о маршрутах внутри компании.'),
        sub('rip', 'RIP', 'Старый протокол обмена маршрутами.'),
      ],
})

const system = (v7: boolean): MenuItem => ({
  id: 'system',
  label: 'System',
  icon: 'system',
  children: [
    sub('clock', 'Clock', 'Дата, время и часовой пояс роутера.'),
    sub('identity', 'Identity', 'Имя роутера. Видно в заголовке WinBox и у соседей.'),
    v7 ? sub('ntp-client', 'NTP Client', 'Точное время из интернета.', 'В v6 пункт назывался SNTP Client.') : sub('sntp-client', 'SNTP Client', 'Точное время из интернета.'),
    sub('packages', 'Packages', 'Версия RouterOS и кнопка Check For Updates.'),
    sub('reboot', 'Reboot', 'Перезагрузка.'),
    sub('reset', 'Reset Configuration', 'Сброс настроек. Галочка No Default Configuration оставляет роутер совсем пустым: с такого роутера и начинается первый квест.'),
    sub('routerboard', 'RouterBOARD', 'Модель платы и обновление загрузчика кнопкой Upgrade.'),
    sub('users', 'Users', 'Кто может войти в роутер. Пользователя admin без пароля оставлять нельзя.'),
  ],
})

const tools: MenuItem = {
  id: 'tools',
  label: 'Tools',
  icon: 'tools',
  children: [
    sub('ip-scan', 'IP Scan', 'Ищет устройства в сети.'),
    sub('mac-server', 'MAC Server', 'Вход в роутер по MAC-адресу, даже если IP не настроен. Спасает, если вы себя отрезали.'),
    sub('ping', 'Ping', 'Проверка связи от имени самого роутера.'),
    sub('torch', 'Torch', 'Показывает, какой трафик идёт через интерфейс прямо сейчас.'),
    sub('traceroute', 'Traceroute', 'Через какие узлы идёт пакет.'),
  ],
}

const bottom = (v7: boolean): MenuItem[] => [
  stub('files', 'Files', 'files', 'Файлы на роутере. Сюда кладут резервную копию настроек кнопкой Backup.'),
  stub('log', 'Log', 'log', 'Журнал событий. Первое место, куда смотрят, если что-то сломалось.'),
  stub('radius', v7 ? 'RADIUS' : 'Radius', 'radius', 'Проверка логинов на внешнем сервере.'),
  tools,
  stub('terminal', 'New Terminal', 'terminal', 'Консоль. В этом тренажёре она выключена нарочно: всё делаем мышкой.'),
  stub('partition', 'Partition', 'partition', 'Две копии системы на одном роутере, чтобы было куда откатиться.'),
  stub('supout', 'Make Supout.rif', 'supout', 'Файл для поддержки MikroTik со всеми сведениями о роутере.'),
  stub('manual', 'Manual', 'manual', 'Открывает руководство MikroTik в браузере.'),
  stub('new-winbox', 'New WinBox', 'newwinbox', 'Ещё одно окно WinBox, например для второго роутера.'),
  stub('exit', 'Exit', 'exit', 'Закрывает WinBox. Настройки уже сохранены: в RouterOS всё применяется сразу.'),
]

const quickSet = stub('quick-set', 'Quick Set', 'quickset', 'Мастер на одну страницу: режим, Wi-Fi, интернет. Годится для первого запуска, но после ручной настройки его лучше не трогать: он может переписать ваши правила.')
const ppp = stub('ppp', 'PPP', 'ppp', 'Подключения с логином и паролем: PPPoE от провайдера, VPN L2TP, SSTP, PPTP.')
const mpls: MenuItem = { id: 'mpls', label: 'MPLS', icon: 'mpls', children: [sub('mpls', 'MPLS', 'Технология сетей провайдеров. Дома и в офисе не нужна.')] }
const ipv6 = (diff?: string): MenuItem => ({ id: 'ipv6', label: 'IPv6', icon: 'ipv6', diff, children: [sub('addresses', 'Addresses', 'Адреса нового поколения. Логика та же, что у IP > Addresses.'), sub('firewall', 'Firewall', 'Отдельный firewall для IPv6. Правила из IP > Firewall на него не действуют.')] })
const interfaces: MenuItem = { id: 'interfaces', label: 'Interfaces', icon: 'interfaces', opens: { window: 'interfaces' } }
const bridge: MenuItem = { id: 'bridge', label: 'Bridge', icon: 'bridge', opens: { window: 'bridge' } }
const mesh = stub('mesh', 'Mesh', 'mesh', 'Беспроводная сеть из нескольких роутеров по протоколу HWMP+.')
const switchItem = stub('switch', 'Switch', 'switch', 'Настройки микросхемы свитча. VLAN на домашних моделях удобнее делать в Bridge.')
const queues = stub('queues', 'Queues', 'queues', 'Ограничение скорости: на устройство, на сеть, по приоритету.')

export const MENU: Record<RosVersion, MenuItem[]> = {
  v6: [
    quickSet,
    stub('capsman', 'CAPsMAN', 'capsman', 'Один роутер управляет всеми точками доступа сразу.'),
    interfaces,
    { id: 'wireless', label: 'Wireless', icon: 'wireless', opens: { window: 'wireless' } },
    bridge,
    ppp,
    switchItem,
    mesh,
    ipMenu('v6'),
    ipv6(),
    mpls,
    routing(false),
    system(false),
    queues,
    ...bottom(false),
  ],
  v7: [
    quickSet,
    { id: 'wifi', label: 'WiFi', icon: 'wireless', opens: { window: 'wifi' }, diff: 'В v6 на этом месте были два пункта: Wireless и CAPsMAN. Управление точками доступа теперь тоже внутри WiFi.' },
    interfaces,
    stub('wireguard', 'WireGuard', 'wireguard', 'Современный быстрый VPN. Настраивается ключами, без сертификатов.', 'В v6 этого пункта не было.'),
    bridge,
    ppp,
    switchItem,
    mesh,
    ipMenu('v7'),
    ipv6('В v6 раздел появлялся только после включения пакета ipv6.'),
    mpls,
    routing(true),
    system(true),
    queues,
    stub('dot1x', 'Dot1X', 'dot1x', 'Проверка логина прямо на порту: без пароля кабель не работает.'),
    ...bottom(true),
  ],
}
