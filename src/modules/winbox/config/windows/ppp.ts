import type { PppSecret } from '@/core/router/types'
import { l2tpLogin, l2tpTrouble } from '@/core/sim/extra/vpn-camera'
import { PLAN } from '@/shared/net/plan'
import type { Ctx, WindowDef } from '../../engine/types'
import { hidden } from '../wifi-common'

/** Кто сейчас подключён. Ноутбук Марины звонит сам: как только настройки сошлись, строка появляется. */
const connected = (ctx: Ctx): PppSecret | undefined => (l2tpTrouble(ctx) === null ? l2tpLogin(ctx) : undefined)

const OLD = 'Приёмная для PPTP. Его шифр давно взломан, и сам MikroTik советует его не включать.'

export const pppWindow: WindowDef = {
  id: 'ppp',
  title: 'PPP',
  size: { w: 800, h: 300 },
  about: 'Всё, где входят по логину и паролю: VPN для сотрудников, PPPoE у провайдеров. Логины лежат на вкладке Secrets, кто подключён прямо сейчас — на Active Connections.',
  diff: 'Окно одинаковое в v6 и v7. Но в v7 для сотрудников из дома чаще берут WireGuard.',
  winbox4: 'Тот же пункт PPP. L2TP Server и остальные кнопки — в полосе справа.',
  tabs: [
    {
      id: 'interface',
      label: 'Interface',
      list: {
        columns: [
          { id: 'name', label: 'Name', width: 130 },
          { id: 'type', label: 'Type', width: 140 },
          { id: 'l2mtu', label: 'L2 MTU', width: 58, align: 'right' },
          { id: 'tx', label: 'Tx', width: 68, align: 'right' },
          { id: 'rx', label: 'Rx', width: 68, align: 'right' },
          { id: 'txPackets', label: 'Tx Packet (p/s)', width: 94, align: 'right' },
          { id: 'rxPackets', label: 'Rx Packet (p/s)', width: 94, align: 'right' },
        ],
        rows: (ctx) => {
          const login = connected(ctx)
          return login ? [{ id: 'l2tp', flags: 'DR', icon: 'row-plain', cells: { name: `<l2tp-${login.name}>`, type: 'L2TP Server Binding', l2mtu: '', tx: '0 bps', rx: '0 bps', txPackets: '0', rxPackets: '0' } }] : []
        },
        buttons: [
          { id: 'ppp-scanner', label: 'PPP Scanner', run: { stub: 'Ищет серверы PPPoE вокруг. Помогает понять, жив ли провайдер.' } },
          { id: 'pptp-server', label: 'PPTP Server', run: { stub: OLD } },
          { id: 'sstp-server', label: 'SSTP Server', run: { stub: 'VPN, который прикидывается обычным https на порту 443 и проходит почти через любой чужой firewall. Нужен сертификат, которому верит Windows.' } },
          { id: 'l2tp-server', label: 'L2TP Server', run: { dialog: 'l2tp-server' }, hint: 'Включить приём сотрудников по L2TP и IPsec.' },
          { id: 'ovpn-server', label: 'OVPN Server', run: { stub: 'Приёмная для OpenVPN. Нужны сертификат и отдельная программа на ноутбуке.' } },
          { id: 'pppoe-scan', label: 'PPPoE Scan', run: { stub: 'Показывает, какие серверы PPPoE отвечают на выбранном порту.' } },
        ],
        empty: 'Пока никто не подключён. Когда сотрудник войдёт, здесь сама появится строка с его именем.',
      },
    },
    { id: 'pppoe-servers', label: 'PPPoE Servers', stub: 'Раздача интернета по логину и паролю. Этим пользуются провайдеры, в офисе не нужно.' },
    {
      id: 'secrets',
      label: 'Secrets',
      list: {
        collection: 'pppSecrets',
        add: { dialog: 'ppp-secret' },
        open: (rowId) => ({ dialog: 'ppp-secret', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 100 },
          { id: 'password', label: 'Password', width: 80 },
          { id: 'service', label: 'Service', width: 60 },
          { id: 'callerId', label: 'Caller ID', width: 80 },
          { id: 'profile', label: 'Profile', width: 130 },
          { id: 'local', label: 'Local Address', width: 100 },
          { id: 'remote', label: 'Remote Address', width: 100 },
        ],
        rows: ({ config }) =>
          config.pppSecrets.map((item) => ({
            id: item.id,
            flags: item.disabled ? 'X' : '',
            comment: item.comment,
            disabled: item.disabled,
            icon: 'row-plain',
            cells: { name: item.name, password: hidden(item.password), service: item.service, callerId: '', profile: item.profile, local: item.localAddress, remote: item.remoteAddress },
          })),
        empty: 'Пока пусто: входить по VPN некому. Один человек — одна запись.',
      },
    },
    {
      id: 'profiles',
      label: 'Profiles',
      list: {
        columns: [
          { id: 'name', label: 'Name', width: 140 },
          { id: 'local', label: 'Local Address', width: 100 },
          { id: 'remote', label: 'Remote Address', width: 100 },
          { id: 'encryption', label: 'Use Encryption', width: 100 },
          { id: 'mss', label: 'Change TCP MSS', width: 110 },
        ],
        rows: () => [
          { id: 'default', flags: '*', icon: 'row-plain', cells: { name: 'default', local: '', remote: '', encryption: 'default', mss: 'yes' } },
          { id: 'default-encryption', flags: '*', icon: 'row-plain', cells: { name: 'default-encryption', local: '', remote: '', encryption: 'yes', mss: 'yes' } },
        ],
      },
    },
    {
      id: 'active',
      label: 'Active Connections',
      list: {
        columns: [
          { id: 'name', label: 'Name', width: 90 },
          { id: 'service', label: 'Service', width: 60 },
          { id: 'callerId', label: 'Caller ID', width: 110 },
          { id: 'encoding', label: 'Encoding', width: 160 },
          { id: 'address', label: 'Address', width: 90 },
          { id: 'uptime', label: 'Uptime', width: 80 },
        ],
        rows: (ctx) => {
          const login = connected(ctx)
          return login ? [{ id: 'l2tp', icon: 'row-plain', cells: { name: login.name, service: 'l2tp', callerId: PLAN.outsideAddress, encoding: 'cbc(aes) + hmac(sha1)', address: login.remoteAddress, uptime: '00:00:27' } }] : []
        },
        empty: 'Сейчас никто не подключён.',
      },
    },
    { id: 'l2tp-secrets', label: 'L2TP Secrets', stub: 'Пароли для самих туннелей L2TP между роутерами. Для сотрудников нужна соседняя вкладка Secrets.' },
  ],
}
