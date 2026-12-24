import type { Trouble } from '../types'

export const noAddress: Trouble = {
  id: 'no-address',
  title: 'Устройство получило адрес 169.254.x.x',
  about: 'Такой адрес устройство придумало себе само: попросило настоящий по DHCP и не дождалось ответа. DNS и NAT тут ни при чём.',
  after: 'Починил? Выдерни и вставь кабель или переподключись к Wi-Fi: устройство спросит адрес заново.',
  steps: (version) => {
    const wifi = version === 'v6' ? 'wlan1' : 'wifi1'
    return [
      {
        id: 'port',
        title: 'Кабель и порт',
        path: ['Interfaces'],
        open: { window: 'interfaces', tab: 'interface' },
        text: 'У порта устройства две буквы: `R` — кабель живой, `S` — порт входит в мост.',
        picture: { kind: 'list', title: 'Interface List', columns: ['Name', 'Type'], rows: [{ flags: 'RS', cells: ['ether2', 'Ethernet'] }] },
        otherwise: [
          { see: 'Буквы R нет', text: `Кабель не воткнут или устройство выключено. Для Wi-Fi смотри строку ${wifi}: там \`R\` появляется, когда кто-то подключён.` },
          { see: 'Есть R, нет S', sample: { flags: 'R', cells: ['ether2'] }, text: 'Порт сам по себе, а DHCP живёт на мосту. Смотри следующий пункт.' },
          { see: 'Серая строка, X', sample: { flags: 'X', cells: ['ether2'], look: 'disabled' }, text: 'Порт выключен. Выдели его и нажми синюю галочку.' },
        ],
        check: 'laptop-port',
      },
      {
        id: 'bridge',
        title: 'Порт в нужном мосту',
        path: ['Bridge', 'Ports'],
        open: { window: 'bridge', tab: 'ports' },
        text: 'Порт есть в списке, и мост у него тот же, что у остальных.',
        picture: { kind: 'list', title: 'Bridge', columns: ['Interface', 'Bridge'], rows: [{ cells: ['ether2', 'bridge-lan'] }] },
        otherwise: [
          { see: 'Порта в списке нет', text: 'Нажми плюс: `Interface`: ether2, `Bridge`: bridge-lan.' },
          { see: 'Серая строка, X', sample: { flags: 'X', cells: ['ether2'], look: 'disabled' }, text: 'Запись выключена. Выдели её и нажми синюю галочку.' },
        ],
        check: 'port-in-bridge',
      },
      {
        id: 'server',
        title: 'DHCP-сервер включён и стоит на мосту',
        path: ['IP', 'DHCP Server', 'DHCP'],
        open: { window: 'dhcp-server', tab: 'dhcp' },
        text: 'Строка обычная, чёрная, в `Interface` — мост.',
        picture: { kind: 'list', title: 'DHCP Server', columns: ['Name', 'Interface', 'Address Pool'], rows: [{ cells: ['dhcp1', 'bridge-lan', 'dhcp_pool0'] }] },
        otherwise: [
          { see: 'Красная строка', sample: { flags: 'I', cells: ['dhcp1'], look: 'invalid' }, text: 'Сервер повесили на ether2, а тот уже внутри моста. Открой запись и выбери bridge-lan.' },
          { see: 'Серая строка, X', sample: { flags: 'X', cells: ['dhcp1'], look: 'disabled' }, text: 'Сервер выключен. Выдели его и нажми синюю галочку.' },
          { see: 'Список пуст', text: 'Нажми `DHCP Setup`, выбери bridge-lan и иди кнопкой `Next` до конца.' },
        ],
        check: 'lan-dhcp',
      },
      {
        id: 'router-address',
        title: 'Адрес роутера тоже на мосту',
        path: ['IP', 'Addresses'],
        open: { window: 'addresses' },
        text: 'Без своего адреса в этой сети роутер не сможет в ней ничего раздать.',
        picture: { kind: 'list', title: 'Address List', columns: ['Address', 'Network', 'Interface'], rows: [{ cells: ['192.168.88.1/24', '192.168.88.0', 'bridge-lan'] }] },
        otherwise: [
          { see: 'Interface: ether2', text: 'Порт внутри моста своего адреса не держит. Открой строку и выбери bridge-lan.' },
          { see: 'Нет /24 на конце', text: 'Без маски это одиночный адрес, сети вокруг него нет. Впиши 192.168.88.1/24.' },
        ],
        check: 'lan-address',
      },
      {
        id: 'pool',
        title: 'Свободные адреса не кончились',
        path: ['IP', 'Pool'],
        open: { window: 'pool' },
        text: 'Диапазон из той же сети, что и роутер, и устройств в доме меньше, чем адресов в нём.',
        picture: { kind: 'list', title: 'IP Pool', columns: ['Name', 'Addresses'], rows: [{ cells: ['dhcp_pool0', '192.168.88.100-192.168.88.254'] }] },
        otherwise: [{ see: 'Диапазон короткий', text: 'Телефоны гостей разбирают его за день. Открой запись и расширь.' }],
        check: 'pool',
      },
      {
        id: 'lease',
        title: 'Видит ли роутер это устройство',
        path: ['IP', 'DHCP Server', 'Leases'],
        open: { window: 'dhcp-server', tab: 'leases' },
        text: 'Найди устройство по MAC-адресу. Статус bound значит, что адрес выдан.',
        picture: {
          kind: 'list',
          title: 'DHCP Server',
          columns: ['Address', 'MAC Address', 'Active Host Name', 'Status'],
          rows: [{ flags: 'D', cells: ['192.168.88.254', 'A4:5E:60:11:22:33', 'LAPTOP', 'bound'] }],
        },
        otherwise: [
          { see: 'offered и дальше ни с места', text: 'Роутер предлагает адрес, а ответ до устройства не доходит. Проверь кабель и следующий пункт.' },
          { see: 'Такого MAC нет', text: 'Не дошёл сам вопрос. Ищи обрыв в первых двух пунктах.' },
        ],
        check: 'laptop-lease',
      },
      {
        id: 'vlan',
        title: 'Порт не уехал в чужой VLAN',
        path: ['Bridge', 'Ports'],
        open: { window: 'bridge', tab: 'ports' },
        text: 'Важно, только если на мосту включён `VLAN Filtering`. Открой порт, вкладка `VLAN`.',
        picture: { kind: 'fields', title: 'Bridge Port <ether2>', fields: [{ label: 'PVID', value: '1' }, { label: 'Frame Types', value: 'admit all' }] },
        otherwise: [
          { see: 'Другой PVID', text: 'Устройство сидит в отдельной сети. Если DHCP в ней нет, адреса не будет. Верни номер, как у моста.' },
          { see: 'admit only VLAN tagged', text: 'Порт ждёт метку, а обычный компьютер её не ставит. Верни admit all.' },
        ],
        check: 'laptop-vlan',
      },
    ]
  },
}
