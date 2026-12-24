import type { Trouble, TroubleStep } from '../types'

/** В v6 метку Wi-Fi вешает мост по PVID порта, в v7 - сам драйвер по полю VLAN ID, поэтому смотрят в разных окнах. */
type WifiStep = Pick<TroubleStep, 'path' | 'open' | 'text' | 'picture' | 'otherwise'>

const mainV6: WifiStep = {
  path: ['Bridge', 'Ports'],
  open: { window: 'bridge', tab: 'ports' },
  text: 'Открой порт Wi-Fi, вкладка `VLAN`: `PVID` такой же, как у моста и проводных портов.',
  picture: { kind: 'fields', title: 'Bridge Port <wlan1>', fields: [{ label: 'PVID', value: '1' }] },
  otherwise: [
    { see: 'Другое число', text: 'Wi-Fi уехал в отдельный VLAN, где роутера нет. Верни тот же номер, что у моста.' },
    { see: 'Проводные порты перевели, а Wi-Fi забыли', text: 'Поставь ему тот же `PVID`, что и проводным портам.' },
  ],
}

const mainV7: WifiStep = {
  path: ['WiFi', 'Datapath'],
  open: { window: 'wifi', tab: 'datapath' },
  text: 'Проводная сеть живёт без меток, значит и у основного профиля поле `VLAN ID` пустое.',
  picture: { kind: 'list', title: 'WiFi', columns: ['Name', 'Bridge', 'VLAN ID'], rows: [{ cells: ['dp-home', 'bridge-lan', ''] }] },
  otherwise: [
    { see: 'В VLAN ID стоит число', text: 'Wi-Fi уехал в отдельный VLAN, где роутера нет. Очисти поле.' },
    { see: 'Проводные порты перевели, а Wi-Fi забыли', text: 'Впиши в `VLAN ID` тот же номер, что стоит в `PVID` у проводных портов.' },
  ],
}

const guestV6: WifiStep = {
  path: ['Bridge', 'Ports'],
  open: { window: 'bridge', tab: 'ports' },
  text: 'Открой порт гостевого Wi-Fi двойным щелчком, вкладка `VLAN`: там номер гостевой сети.',
  picture: { kind: 'fields', title: 'Bridge Port <wlan-guest>', fields: [{ label: 'PVID', value: '20' }, { label: 'Frame Types', value: 'admit all' }] },
  otherwise: [
    { see: 'PVID 1', text: 'Гости попали в общую сеть. Впиши 20.' },
    { see: 'admit only VLAN tagged', text: 'Порт ждёт метку, а телефоны её не ставят. Верни admit all.' },
    { see: 'В окне wlan-guest стоит use tag', text: 'Метка вешается дважды. Оставь одно: или `PVID` 20 на порту, или `VLAN Mode`: use tag.' },
  ],
}

const guestV7: WifiStep = {
  path: ['WiFi', 'Datapath'],
  open: { window: 'wifi', tab: 'datapath' },
  text: 'У гостевого профиля заполнено поле `VLAN ID`. Порт Wi-Fi в `Bridge > VLANs` появится сам, с флагом `D`.',
  picture: { kind: 'list', title: 'WiFi', columns: ['Name', 'Bridge', 'VLAN ID'], rows: [{ cells: ['dp-guest', 'bridge-lan', '20'] }] },
  otherwise: [
    { see: 'VLAN ID пустой', text: 'Гости попали в общую сеть. Открой профиль и впиши 20.' },
    { see: 'Стоит драйвер wifi-qcom-ac', text: 'У него `VLAN ID` не работает. Очисти поле и поставь `PVID` 20 на порт гостевого Wi-Fi в `Bridge > Ports`.' },
  ],
}

export const wifiVlan: Trouble = {
  id: 'wifi-vlan',
  title: 'Отвалился Wi-Fi после включения VLAN Filtering',
  about: 'Сеть видно, пароль подходит, а адреса нет. Интернет нужен прямо сейчас — выключи гостевой Wi-Fi и сними `VLAN Filtering` на мосту. Без этой галочки метки не работают, и гости оказались бы в домашней сети.',
  after: 'Всё сходится, а адреса нет? Пройди список про 169.254.x.x: дальше ищут уже DHCP.',
  steps: (version) => [
    {
      id: 'get-in',
      title: 'Попасть в роутер, если он тоже пропал',
      path: [],
      where: 'Окно входа WinBox, вкладка Neighbors',
      text: 'Щёлкни не по IP, а по `MAC Address` в строке роутера и нажми `Connect`. Так пускает и без рабочего IP.',
      picture: { kind: 'list', title: 'WinBox', columns: ['MAC Address', 'IP Address', 'Identity'], rows: [{ cells: ['4C:5E:0C:AA:BB:02', '192.168.88.1', 'MikroTik'] }] },
      otherwise: [
        { see: 'Вошёл', text: 'Открой `Bridge > Bridge`, двойной щелчок по мосту, вкладка `VLAN`, сними `VLAN Filtering` и нажми `OK`. Гостевой Wi-Fi на это время выключи.' },
        { see: 'Роутера в списке нет', text: 'Воткни кабель в другой порт и обнови список. Последнее средство — сброс настроек.' },
      ],
    },
    {
      id: 'tagged',
      title: 'Мост вписан в Tagged',
      path: ['Bridge', 'VLANs'],
      open: { window: 'bridge', tab: 'vlans' },
      text: 'В строке гостевого VLAN сам мост стоит в `Current Tagged`. Через него кадры попадают к роутеру.',
      picture: {
        kind: 'list',
        title: 'Bridge',
        columns: ['Bridge', 'VLAN IDs', 'Current Tagged', 'Current Untagged'],
        rows:
          version === 'v6'
            ? [{ cells: ['bridge-lan', '20', 'bridge-lan, ether5', 'wlan-guest'] }]
            : [{ cells: ['bridge-lan', '20', 'bridge-lan, ether5', ''] }, { flags: 'D', cells: ['bridge-lan', '20', 'wifi-guest', ''], comment: 'added by wifi' }],
      },
      otherwise: [
        { see: 'Моста в Current Tagged нет', text: 'Самая частая причина. Открой строку и добавь `bridge-lan` в `Tagged`.' },
        { see: 'Строки VLAN 20 нет', text: 'Нажми плюс: `Bridge`: bridge-lan, `VLAN IDs`: 20, в `Tagged` — bridge-lan.' },
      ],
      check: 'bridge-tagged',
    },
    { id: 'main-wifi', title: 'Основной Wi-Fi там же, где мост и провода', ...(version === 'v6' ? mainV6 : mainV7), check: 'main-wifi' },
    { id: 'guest', title: 'Гостевой Wi-Fi в своём VLAN', ...(version === 'v6' ? guestV6 : guestV7), check: 'guest-vlan' },
    {
      id: 'vlan-address',
      title: 'У роутера есть адрес в гостевой сети',
      path: ['IP', 'Addresses'],
      open: { window: 'addresses' },
      text: 'Адрес гостевой сети стоит на VLAN-интерфейсе, а не на мосту.',
      picture: { kind: 'list', title: 'Address List', columns: ['Address', 'Network', 'Interface'], rows: [{ cells: ['192.168.20.1/24', '192.168.20.0', 'vlan20-guest'] }] },
      otherwise: [
        { see: 'Interface: bridge-lan', text: 'Гости этот адрес не увидят. Открой строку и выбери vlan20-guest.' },
        { see: 'vlan20-guest нет в списке', text: 'Создай его: `Interfaces`, плюс, `VLAN`, `VLAN ID`: 20, `Interface`: bridge-lan.' },
      ],
      check: 'vlan-address',
    },
    {
      id: 'vlan-dhcp',
      title: 'Гостям есть кому раздать адрес',
      path: ['IP', 'DHCP Server', 'DHCP'],
      open: { window: 'dhcp-server', tab: 'dhcp' },
      text: 'У гостей свой DHCP-сервер, и стоит он на VLAN-интерфейсе.',
      picture: { kind: 'list', title: 'DHCP Server', columns: ['Name', 'Interface', 'Address Pool'], rows: [{ cells: ['dhcp2', 'vlan20-guest', 'dhcp_pool1'] }] },
      otherwise: [
        { see: 'Гостевого сервера нет', text: 'Кнопка `DHCP Setup`, интерфейс vlan20-guest, дальше `Next` до конца.' },
        { see: 'Красная строка', sample: { flags: 'I', cells: ['dhcp2'], look: 'invalid' }, text: 'Сервер повесили на порт внутри моста. Открой и выбери vlan20-guest.' },
      ],
      check: 'vlan-dhcp',
    },
    {
      id: 'safe-mode',
      title: 'В следующий раз: сначала Safe Mode',
      path: [],
      where: 'Верхняя панель WinBox',
      text: 'Нажми `Safe Mode`, и только потом ставь `VLAN Filtering`. Отрезал себя — роутер сам вернёт настройки назад.',
      picture: { kind: 'safe-mode' },
      otherwise: [
        { see: 'Связь пропала', text: 'Закрой WinBox и подожди. Если соединение зависло, роутер заметит это минут через девять.' },
        { see: 'Всё работает', text: 'Отожми `Safe Mode`: только тогда изменения останутся.' },
      ],
    },
  ],
}
