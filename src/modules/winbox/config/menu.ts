import type { RosVersion } from '@/core/router/types'
import type { MenuItem } from '../engine/types'

/**
 * Левое меню. Порядок пунктов v6 снят со скриншотов WinBox 3 в руководстве MikroTik,
 * порядок v7 - со скриншота RouterOS 7.24 (низ списка там, где New WinBox и Exit, - из WinBox 3).
 * Подменю v6 собраны по двум описаниям WinBox 3, для v7 их скриншотов нет: состав взят оттуда же и по памяти.
 */
const stub = (id: string, label: string, icon: MenuItem['icon'], text: string, diff?: string): MenuItem => ({ id, label, icon, stub: text, diff })
const sub = (id: string, label: string, text: string, diff?: string): MenuItem => ({ id, label, stub: text, diff })

const ipMenu = (version: RosVersion): MenuItem => {
  const v7 = version === 'v7'
  const items: (MenuItem | false)[] = [
    sub('arp', 'ARP', 'Таблица «какой IP у какого MAC». Удобно посмотреть, кого роутер видит в сети.'),
    !v7 && sub('accounting', 'Accounting', 'Старый учёт трафика по адресам. В v7 его убрали.'),
    { id: 'addresses', label: 'Addresses', opens: { window: 'addresses' } },
    sub('cloud', 'Cloud', 'Бесплатное имя вида xxxx.sn.mynetname.net, которое всегда указывает на твой роутер. Выручает, если белый адрес меняется.'),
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
    sub('socks', 'Socks', 'Прокси SOCKS. Если он включён, а тебе он не нужен, роутер могли взломать.'),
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
        sub('nexthops', 'Nexthops', 'Соседи, которым роутер отдаёт пакеты, и видны ли они сейчас.', 'В v6 это была вкладка Nexthops в окне IP > Routes.'),
        sub('ospf', 'OSPF', 'Роутеры сами договариваются о маршрутах внутри компании.', 'Вместо Networks теперь Interface Templates.'),
        sub('rules', 'Rules', 'Правила «этот трафик веди по другой таблице маршрутов».', 'В v6 это была вкладка Rules в окне IP > Routes.'),
        sub('tables', 'Tables', 'Список таблиц маршрутов. Свою таблицу надо сначала создать здесь с галочкой FIB.', 'В v6 таблица появлялась сама, стоило вписать Routing Mark.'),
      ]
    : [
        sub('bfd', 'BFD', 'Быстро замечает, что соседний роутер пропал.'),
        sub('bgp', 'BGP', 'Обмен маршрутами между провайдерами. Дома не нужен.'),
        sub('filters', 'Filters', 'Какие маршруты принимать и отдавать.'),
        sub('mme', 'MME', 'Старый протокол для беспроводных сетей из многих узлов.'),
        sub('ospf', 'OSPF', 'Роутеры сами договариваются о маршрутах внутри компании.'),
        sub('ospfv3', 'OSPFv3', 'То же самое для IPv6.'),
        sub('prefix-lists', 'Prefix Lists', 'Списки сетей для фильтров маршрутов.'),
        sub('rip', 'RIP', 'Старый протокол обмена маршрутами.'),
      ],
})

const system = (v7: boolean): MenuItem => ({
  id: 'system',
  label: 'System',
  icon: 'system',
  children: [
    !v7 && sub('auto-upgrade', 'Auto Upgrade', 'Обновляет сразу несколько роутеров с одного главного.'),
    sub('certificates', 'Certificates', 'Сертификаты для VPN, https и проверки серверов.'),
    sub('clock', 'Clock', 'Дата, время и часовой пояс роутера.'),
    sub('console', 'Console', 'Настройки последовательного порта.'),
    sub('disks', 'Disks', 'Флешки и диски, подключённые к роутеру.'),
    !v7 && sub('drivers', 'Drivers', 'Какие драйверы загружены. Заглядывают сюда редко.'),
    sub('health', 'Health', 'Температура и напряжение. Есть не на всех моделях.'),
    sub('history', 'History', 'Что меняли в настройках. По этому списку работают Undo и Redo.'),
    sub('identity', 'Identity', 'Имя роутера. Видно в заголовке WinBox и у соседей.'),
    sub('leds', 'LEDs', 'Чем мигают лампочки на корпусе.'),
    sub('license', 'License', 'Уровень лицензии. В купленном роутере она уже есть.'),
    sub('logging', 'Logging', 'Какие события писать в Log и куда ещё их отправлять.'),
    v7 && sub('ntp-client', 'NTP Client', 'Точное время из интернета.', 'В v6 пункт назывался SNTP Client.'),
    v7 && sub('ntp-server', 'NTP Server', 'Раздаёт точное время устройствам в сети.', 'В v6 пункт появлялся только с пакетом ntp.'),
    sub('packages', 'Packages', 'Версия RouterOS и кнопка Check For Updates.'),
    sub('password', 'Password', 'Сменить свой пароль. На новом роутере это первое дело.'),
    sub('ports', 'Ports', 'Последовательные порты и USB, а не гнёзда Ethernet.'),
    sub('reboot', 'Reboot', 'Перезагрузка.'),
    sub('reset', 'Reset Configuration', 'Сброс настроек. Галочка No Default Configuration оставляет роутер совсем пустым: с такого роутера и начинается первый квест.'),
    sub('resources', 'Resources', 'Модель, загрузка процессора, память и время работы без перезагрузки.'),
    sub('routerboard', 'RouterBOARD', 'Модель платы и обновление загрузчика кнопкой Upgrade.'),
    !v7 && sub('sntp-client', 'SNTP Client', 'Точное время из интернета.'),
    sub('scheduler', 'Scheduler', 'Запускает скрипты по расписанию.'),
    sub('scripts', 'Scripts', 'Свои скрипты на языке RouterOS.'),
    sub('shutdown', 'Shutdown', 'Выключение. Включить обратно можно только питанием.'),
    sub('special-login', 'Special Login', 'Вход через роутер на устройство, подключённое к последовательному порту.'),
    sub('users', 'Users', 'Кто может войти в роутер. Пользователя admin без пароля оставлять нельзя.'),
    sub('watchdog', 'Watchdog', 'Перезагружает роутер, если он завис или пропала связь.'),
  ].filter((item) => item !== false),
})

const tools: MenuItem = {
  id: 'tools',
  label: 'Tools',
  icon: 'tools',
  children: [
    sub('btest-server', 'BTest Server', 'Отвечает на проверку скорости от другого MikroTik.'),
    sub('bandwidth-test', 'Bandwidth Test', 'Скорость между двумя MikroTik. Процессор при этом занят, поэтому цифры бывают занижены.'),
    sub('email', 'Email', 'Почтовый ящик, с которого роутер шлёт уведомления.'),
    sub('flood-ping', 'Flood Ping', 'Много ping подряд: ищет потери на линии.'),
    sub('graphing', 'Graphing', 'Графики загрузки каналов и процессора.'),
    sub('ip-scan', 'IP Scan', 'Ищет устройства в сети.'),
    sub('mac-server', 'MAC Server', 'Вход в роутер по MAC-адресу, даже если IP не настроен. Спасает, если после неудачной правки по IP уже не войти.'),
    sub('netwatch', 'Netwatch', 'Следит за адресом и запускает скрипт, если он пропал. Так включают резервный интернет.'),
    sub('packet-sniffer', 'Packet Sniffer', 'Записывает сами пакеты, чтобы потом рассмотреть их в Wireshark.'),
    sub('ping', 'Ping', 'Проверка связи от имени самого роутера.'),
    sub('ping-speed', 'Ping Speed', 'Грубо оценивает скорость по ping.'),
    sub('profile', 'Profile', 'Чем занят процессор роутера.'),
    sub('romon', 'RoMON', 'Вход на соседние MikroTik через один, даже если у них нет IP.'),
    sub('sms', 'SMS', 'Сообщения через модем.'),
    sub('telnet', 'Telnet', 'Вход с роутера на другое устройство.'),
    sub('torch', 'Torch', 'Показывает, какой трафик идёт через интерфейс прямо сейчас.'),
    sub('traceroute', 'Traceroute', 'Через какие узлы идёт пакет.'),
    sub('traffic-generator', 'Traffic Generator', 'Создаёт нагрузку для испытаний.'),
    sub('traffic-monitor', 'Traffic Monitor', 'Запускает скрипт, когда трафика стало больше или меньше порога.'),
  ],
}

const dot1x = stub('dot1x', 'Dot1X', 'dot1x', 'Проверка логина прямо на порту: без пароля кабель не работает.')
const bottom = (v7: boolean): MenuItem[] => [
  stub('files', 'Files', 'files', 'Файлы на роутере. Сюда кладут резервную копию настроек кнопкой Backup.'),
  stub('log', 'Log', 'log', 'Журнал событий. Первое место, куда смотрят, если что-то сломалось.'),
  stub('radius', v7 ? 'RADIUS' : 'Radius', 'radius', 'Проверка логинов на внешнем сервере.'),
  tools,
  stub('terminal', 'New Terminal', 'terminal', 'Консоль. В этом тренажёре она выключена нарочно: всё делаем мышкой.'),
  !v7 && dot1x,
  stub('partition', 'Partition', 'partition', 'Две копии системы на одном роутере, чтобы было куда откатиться.'),
  stub('supout', 'Make Supout.rif', 'supout', 'Файл для поддержки MikroTik со всеми сведениями о роутере.'),
  stub('manual', 'Manual', 'manual', 'Открывает руководство MikroTik в браузере.'),
  stub('new-winbox', 'New WinBox', 'newwinbox', 'Ещё одно окно WinBox, например для второго роутера.'),
  stub('exit', 'Exit', 'exit', 'Закрывает WinBox. Настройки уже сохранены: в RouterOS всё применяется сразу.'),
].filter((item) => item !== false)

const quickSet = stub('quick-set', 'Quick Set', 'quickset', 'Мастер на одну страницу: режим, Wi-Fi, интернет. Годится для первого запуска, но после ручной настройки его лучше не трогать: он может переписать твои правила.')
const ppp = stub('ppp', 'PPP', 'ppp', 'Подключения с логином и паролем: PPPoE от провайдера, VPN L2TP, SSTP, PPTP.')
const mpls: MenuItem = { id: 'mpls', label: 'MPLS', icon: 'mpls', children: [sub('mpls', 'MPLS', 'Технология сетей провайдеров. Дома и в офисе не нужна.')] }
const IPV6_ITEMS: MenuItem[] = [
  sub('addresses', 'Addresses', 'Адреса нового поколения. Логика та же, что у IP > Addresses.'),
  sub('dhcp-client', 'DHCP Client', 'Просит у провайдера целую сеть адресов IPv6.'),
  sub('dhcp-relay', 'DHCP Relay', 'Передаёт запросы DHCPv6 на сервер в другой сети.'),
  sub('dhcp-server', 'DHCP Server', 'Раздаёт сети IPv6 другим роутерам.'),
  sub('firewall', 'Firewall', 'Отдельный firewall для IPv6. Правила из IP > Firewall на него не действуют.'),
  sub('nd', 'ND', 'Роутер объявляет себя в сети, и устройства сами собирают себе адреса.'),
  sub('neighbors', 'Neighbors', 'Соседи по IPv6: то же, что таблица ARP.'),
  sub('pool', 'Pool', 'Запас сетей IPv6, из которого раздают адреса.'),
  sub('routes', 'Routes', 'Маршруты IPv6.'),
  sub('settings', 'Settings', 'Общие настройки IPv6.'),
]
const ipv6 = (diff?: string): MenuItem => ({ id: 'ipv6', label: 'IPv6', icon: 'ipv6', diff, children: IPV6_ITEMS })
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
    dot1x,
    ...bottom(true),
  ],
}
