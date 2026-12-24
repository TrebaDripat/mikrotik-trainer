import type { Trouble } from '../types'

export const portForward: Trouble = {
  id: 'port-forward',
  title: 'Не работает проброс порта',
  about: 'Пример на весь список: снаружи 203.0.113.10:8080, внутри камера 192.168.88.50:80. Подставляй свои числа.',
  after: 'Всё сходится, а снаружи тишина? Спроси провайдера, не закрывает ли он входящие порты.',
  steps: () => [
    {
      id: 'device',
      title: 'Камера жива и адрес прежний',
      path: ['IP', 'DHCP Server', 'Leases'],
      open: { window: 'dhcp-server', tab: 'leases' },
      text: 'Строка камеры: статус bound, буквы `D` нет. Теперь открой 192.168.88.50 в браузере домашнего компьютера: страница камеры должна появиться.',
      picture: {
        kind: 'list',
        title: 'DHCP Server',
        columns: ['Address', 'MAC Address', 'Active Host Name', 'Status'],
        rows: [{ cells: ['192.168.88.50', 'B8:27:EB:44:55:66', 'IPCAM', 'bound'] }],
      },
      otherwise: [
        { see: 'Дома тоже не открывается', text: 'Проброс ни при чём, сначала почини саму камеру.' },
        { see: 'Есть буква D', sample: { flags: 'D', cells: ['192.168.88.50'] }, text: 'Адрес временный: однажды сменится, а правило будет стучаться по старому. Выдели строку и нажми `Make Static`.' },
        { see: 'waiting', text: 'Камера выключена, отключена от сети или живёт с другим адресом, который ей вписали руками.' },
      ],
      check: 'camera-lease',
    },
    {
      id: 'outside',
      title: 'Проверяй только снаружи',
      path: [],
      where: 'Телефон, Wi-Fi выключен',
      text: 'Открой адрес через мобильный интернет. Проверка из своей же сети ничего не скажет.',
      picture: { kind: 'url', text: 'http://203.0.113.10:8080' },
      otherwise: [
        { see: 'Проверял из дома', text: 'Правило ждёт пакет с порта провайдера, а твой пришёл изнутри. Поэтому из дома не откроется, даже когда всё настроено верно. Чтобы открывалось, нужны ещё два правила, их зовут hairpin NAT.' },
        { see: 'Ping проходит', text: 'Это ничего не доказывает: на ping отвечает сам роутер, а не камера.' },
      ],
    },
    {
      id: 'white-address',
      title: 'Адрес у роутера белый',
      path: ['IP', 'Addresses'],
      open: { window: 'addresses' },
      text: 'Сравни адрес на порту провайдера с тем, который показывает любой сайт «мой IP». Они должны совпасть.',
      picture: { kind: 'list', title: 'Address List', columns: ['Address', 'Network', 'Interface'], rows: [{ flags: 'D', cells: ['203.0.113.10/24', '203.0.113.0', 'ether1-wan'] }] },
      otherwise: [
        { see: '10.x, 192.168.x, 172.16–31.x, 100.64–127.x', text: 'Адрес серый: между тобой и интернетом ещё один роутер, чаще всего провайдера. Снаружи до твоего не достучаться. Проси у провайдера белый адрес.' },
      ],
      check: 'white-address',
    },
    {
      id: 'rule',
      title: 'Правило dst-nat',
      path: ['IP', 'Firewall', 'NAT'],
      open: { window: 'firewall', tab: 'nat' },
      text: 'Открой его двойным щелчком: на вкладке `Action` стоят `To Addresses` 192.168.88.50 и `To Ports` 80.',
      picture: {
        kind: 'list',
        title: 'Firewall',
        columns: ['Action', 'Chain', 'Protocol', 'Dst. Port', 'In. Interface'],
        rows: [{ cells: ['dst-nat', 'dstnat', '6 (tcp)', '8080', 'ether1-wan'] }],
      },
      otherwise: [
        { see: 'accept вместо dst-nat', text: 'Забыли вкладку `Action`. Выбери dst-nat и впиши адрес и порт камеры.' },
        { see: 'Другой To Addresses', text: 'Правило ведёт к старому адресу. Впиши тот, что видел в первом пункте.' },
        { see: 'Серая строка, X', sample: { flags: 'X', cells: ['dst-nat'], look: 'disabled' }, text: 'Правило выключено. Выдели его и нажми синюю галочку.' },
      ],
      check: 'dst-nat',
    },
    {
      id: 'counter',
      title: 'Доходит ли пакет до роутера',
      // Без кнопки «Открыть в тренажёре»: счётчики там всегда стоят на нуле и обманули бы.
      path: ['IP', 'Firewall', 'NAT'],
      text: 'Попробуй ещё раз снаружи и смотри на счётчик `Packets` у своего правила. Каждая новая попытка его увеличивает.',
      picture: { kind: 'list', title: 'Firewall', columns: ['Action', 'Dst. Port', 'Bytes', 'Packets'], rows: [{ cells: ['dst-nat', '8080', '60 B', '1'] }] },
      otherwise: [
        { see: 'Остаётся 0', text: 'Пакет не дошёл или его раньше поймало другое правило dstnat. Сверь адрес и порт, потом попробуй снаружи другой порт: этот мог закрыть провайдер.' },
        { see: 'Растёт, но не открывается', text: 'До роутера всё хорошо. Обрыв внутри: смотри два последних пункта.' },
      ],
    },
    {
      id: 'filter',
      title: 'Filter Rules пропускает',
      path: ['IP', 'Firewall', 'Filter Rules'],
      open: { window: 'firewall', tab: 'filter' },
      text: 'Разрешение для камеры стоит выше запрета, и порт в нём внутренний: 80.',
      picture: {
        kind: 'list',
        title: 'Firewall',
        columns: ['#', 'Action', 'Chain', 'Dst. Address', 'Dst. Port', 'In. Interface'],
        rows: [
          { cells: ['6', 'accept', 'forward', '192.168.88.50', '80', 'ether1-wan'] },
          { cells: ['7', 'drop', 'forward', '', '', 'ether1-wan'], comment: 'drop all from WAN to LAN' },
        ],
      },
      otherwise: [
        { see: 'accept ниже drop', text: 'Очередь до него не доходит. Перетащи строку мышкой выше запрета.' },
        { see: 'Dst. Port 8080', text: 'К этому месту адрес уже подменён, и правило видит внутренний порт. Впиши 80.' },
        { see: 'drop all from WAN not DSTNATed', text: 'Заводское правило. Проброшенное оно и так пускает, отдельное разрешение не нужно.' },
      ],
      check: 'forward-filter',
    },
    {
      id: 'reply',
      title: 'Камера отвечает',
      path: ['IP', 'Firewall', 'Connections'],
      text: 'Пока телефон пробует открыть адрес, в списке есть его строка. Буква `d` — сработал проброс, `S` — камера ответила.',
      picture: { kind: 'list', title: 'Firewall', columns: ['Src. Address', 'Dst. Address', 'TCP State'], rows: [{ flags: 'SACd', cells: ['198.51.100.77:40312', '203.0.113.10:8080', 'established'] }] },
      otherwise: [
        { see: 'd есть, S нет', text: 'Ответа не было. Чаще всего у камеры в её настройках не тот шлюз: должен быть 192.168.88.1.' },
        { see: 'Строки нет', text: 'Пакет не дошёл или его остановили. Вернись к двум пунктам выше.' },
      ],
    },
  ],
}
