import type { Trouble } from '../types'

export const noInternet: Trouble = {
  id: 'no-internet',
  title: 'Нет интернета',
  about: 'Пункты идут от провайдера к устройствам. Первый сразу покажет, с какой стороны обрыв.',
  after: 'Всё на месте, а сайты молчат? Открой `Log`, там видно последние события, и звони провайдеру: роутер свою часть делает.',
  steps: (version) => {
    const v7 = version === 'v7'
    return [
      {
        id: 'ping',
        title: 'Есть ли интернет у самого роутера',
        path: ['Tools', 'Ping'],
        open: { window: 'ping' },
        text: 'Впиши в `Ping To` адрес 8.8.8.8 и нажми `Start`. Ответы идут — провайдер ни при чём, переходи сразу к пятому пункту.',
        picture: { kind: 'list', title: 'Ping', columns: ['Host', 'Time'], rows: [{ cells: ['8.8.8.8', '12ms'] }, { cells: ['8.8.8.8', '11ms'] }] },
        otherwise: [{ see: 'timeout или другая ошибка', text: 'Роутер сам сидит без интернета. Причина в одном из трёх следующих пунктов.' }],
        check: 'router-online',
      },
      {
        id: 'cable',
        title: 'Кабель провайдера',
        path: ['Interfaces'],
        open: { window: 'interfaces', tab: 'interface' },
        text: 'У порта провайдера стоит буква `R`: связь по кабелю есть.',
        picture: { kind: 'list', title: 'Interface List', columns: ['Name', 'Type'], rows: [{ flags: 'R', cells: ['ether1-wan', 'Ethernet'] }] },
        otherwise: [
          { see: 'Буквы R нет', text: 'Роутер не чувствует кабель. Переткни его с обеих сторон и проверь, включено ли оборудование провайдера.' },
          { see: 'Серая строка, X', sample: { flags: 'X', cells: ['ether1-wan'], look: 'disabled' }, text: 'Порт выключен. Выдели его и нажми синюю галочку.' },
          { see: 'Рядом с R стоит S', sample: { flags: 'RS', cells: ['ether1-wan'] }, text: 'Порт провайдера попал в мост. Удали его из `Bridge > Ports`.' },
        ],
        check: 'wan-link',
      },
      {
        id: 'address',
        title: 'Адрес от провайдера',
        path: ['IP', 'DHCP Client'],
        open: { window: 'dhcp-client' },
        text: 'В колонке `Status` слово bound, рядом адрес.',
        picture: { kind: 'list', title: 'DHCP Client', columns: ['Interface', 'IP Address', 'Status'], rows: [{ cells: ['ether1-wan', '203.0.113.10/24', 'bound'] }] },
        otherwise: [
          { see: 'searching...', text: 'Роутер просит адрес, а провайдер молчит. Сверь порт в `Interface`. Порт верный — звони провайдеру: он мог запомнить MAC прежнего роутера.' },
          { see: 'Список пуст', text: 'Нажми плюс, `Interface`: ether1-wan, `Add Default Route`: yes.' },
          { see: 'Провайдер дал логин и пароль', text: 'Это PPPoE, адрес приходит не сюда. Смотри `PPP > Interface`: у подключения должна быть буква `R`.' },
        ],
        check: 'wan-address',
      },
      {
        id: 'route',
        title: 'Дорога наружу',
        path: ['IP', 'Routes'],
        open: { window: 'routes' },
        text: `Есть строка 0.0.0.0/0, что значит «всё остальное», и в её флагах буква \`A\`: дорога работает.`,
        picture: { kind: 'list', title: 'Route List', columns: ['Dst. Address', 'Gateway', 'Distance'], rows: [{ flags: v7 ? 'DAd' : 'DAS', cells: ['0.0.0.0/0', '203.0.113.1', '1'] }] },
        otherwise: [
          { see: 'Строки 0.0.0.0/0 нет', text: 'Роутер не знает, куда слать пакеты. Открой запись в `IP > DHCP Client` и поставь `Add Default Route`: yes.' },
          { see: 'Нет буквы A', sample: { flags: v7 ? 'Is' : 'S', cells: ['0.0.0.0/0'] }, text: 'Маршрут записан, но не работает: до шлюза не достать или его обошёл маршрут с меньшим `Distance`.' },
        ],
        check: 'default-route',
      },
      {
        id: 'nat',
        title: 'Подмена серого адреса на белый',
        path: ['IP', 'Firewall', 'NAT'],
        open: { window: 'firewall', tab: 'nat' },
        text: 'Строка masquerade, в `Out. Interface` — порт провайдера.',
        picture: { kind: 'list', title: 'Firewall', columns: ['#', 'Action', 'Chain', 'Out. Interface'], rows: [{ cells: ['0', 'masquerade', 'srcnat', 'ether1-wan'] }] },
        otherwise: [
          { see: 'Строки нет', text: 'Нажми плюс, `Chain`: srcnat, `Out. Interface`: ether1-wan, на вкладке `Action` выбери masquerade.' },
          { see: 'Серая строка, X', sample: { flags: 'X', cells: ['masquerade'], look: 'disabled' }, text: 'Правило выключено. Выдели его и нажми синюю галочку.' },
          { see: 'Вместо порта список WAN', text: 'Так на заводской настройке. Проверь, что в `Interfaces > Interface List` порт провайдера записан в список WAN.' },
        ],
        check: 'masquerade',
      },
      {
        id: 'gateway',
        title: 'Какой шлюз получают устройства',
        path: ['IP', 'DHCP Server', 'Networks'],
        open: { window: 'dhcp-server', tab: 'networks' },
        text: 'В `Gateway` стоит адрес самого роутера.',
        picture: { kind: 'list', title: 'DHCP Server', columns: ['Address', 'Gateway', 'DNS Servers'], rows: [{ cells: ['192.168.88.0/24', '192.168.88.1', '192.168.88.1'] }] },
        otherwise: [
          { see: 'Gateway пустой или чужой', text: 'Устройства не знают, кому отдать пакет для интернета. Впиши 192.168.88.1 и переподключи устройство: новые настройки оно спросит при подключении.' },
          { see: 'На устройстве 169.254.x.x', text: 'До шлюза дело не дошло, адреса нет совсем. Для этого есть свой список, последний.' },
        ],
        check: 'dhcp-network',
      },
      {
        id: 'dns',
        title: 'Имена сайтов',
        path: ['IP', 'DNS'],
        text: 'Верный признак беды здесь: 8.8.8.8 отвечает, а сайты по имени не открываются.',
        picture: { kind: 'fields', title: 'DNS Settings', fields: [{ label: 'Dynamic Servers', value: '203.0.113.53' }, { label: 'Allow Remote Requests', value: true }] },
        otherwise: [
          { see: 'Галочка снята', text: 'Роутер не отвечает устройствам на вопросы об именах. Поставь `Allow Remote Requests`. Снаружи порт 53 при этом должен быть закрыт в `Filter Rules`.' },
          { see: 'Серверов нет', text: 'Роутеру самому не у кого спросить. Впиши 8.8.8.8 в поле `Servers`.' },
        ],
        check: 'dns',
      },
      {
        id: 'filter',
        title: 'Firewall не режет своих',
        path: ['IP', 'Firewall', 'Filter Rules'],
        open: { window: 'firewall', tab: 'filter' },
        text: 'Здесь drop касается только `In. Interface`: ether1-wan, то есть «только снаружи». Если у тебя в конце forward стоит drop без условий, выше него должен быть accept для своих.',
        picture: { kind: 'list', title: 'Firewall', columns: ['#', 'Action', 'Chain', 'In. Interface'], rows: [{ cells: ['7', 'drop', 'forward', 'ether1-wan'], comment: 'drop all from WAN to LAN' }] },
        otherwise: [
          { see: 'drop в forward, а колонки пустые', text: 'Открой правило. Стоит `Connection State`: invalid — всё в порядке. Условий нет совсем — тоже нормально, если правило последнее, а выше есть accept для своих. Нет accept — добавь: `Chain`: forward, `In. Interface`: bridge-lan, `Out. Interface`: ether1-wan, `Action`: accept, и перетащи выше запрета. Сам drop не выключай: он закрывает сеть снаружи.' },
          { see: 'Красная строка', sample: { flags: 'I', cells: ['drop'], look: 'invalid' }, text: 'Правило ссылается на интерфейс, которого уже нет или который ушёл в мост. Открой и выбери заново.' },
        ],
        check: 'lan-to-wan',
      },
    ]
  },
}
