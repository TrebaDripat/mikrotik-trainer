import { MAC, PLAN } from '@/shared/net/plan'
import { FOREIGN_MAC, UNKNOWN_MAC, type Parcel, type RouterPage, type Scenario } from './types'

const worker = { ip: PLAN.vpnClient, port: 40000 }
const camera = { ip: PLAN.cameraAddress, port: Number(PLAN.forwardInnerPort) }
const phoneEnd = { ip: PLAN.outsideAddress, port: 51820 }
const routerEnd = { ip: PLAN.wanAddress, port: Number(PLAN.wireguardPort) }

const request = (from: Parcel['from'], to: Parcel['to']): Parcel => ({ name: 'Запрос камере', from, to, inside: 'Покажи картинку с камеры' })
const response = (from: Parcel['from'], to: Parcel['to']): Parcel => ({ name: 'Ответ камеры', from, to, inside: 'Вот картинка' })

const peers = (mark?: RouterPage['mark']): RouterPage => ({
  title: 'Кому можно в туннель',
  tab: 'Peers',
  mark,
  rows: [
    { label: 'кто', value: 'телефон Марины' },
    { label: 'его адрес внутри', value: PLAN.vpnClient },
    { label: 'адрес роутера', value: PLAN.vpnGateway },
  ],
})

export const vpn: Scenario = {
  id: 'vpn',
  label: 'VPN',
  question: 'Как серый адрес проезжает через интернет',
  lesson: 'tunnel',
  intro: {
    what: 'VPN кладёт пакет внутрь другого пакета и запирает. Снаружи видны только два конца туннеля, а внутри едет обычная посылка для офисной сети.',
    why: 'Сотрудник из дома видит офис так, будто сидит за соседним столом, и для этого не надо открывать камеру и папки всему интернету.',
    without: 'Без туннеля пришлось бы пробрасывать порт на каждое устройство, и в каждую такую дверь стучались бы чужие.',
  },
  actors: ['camera', 'router', 'provider', 'phone'],
  steps: [
    {
      id: 'inner',
      title: 'Телефон пишет камере по внутреннему адресу',
      path: ['phone'],
      parcel: request({ ...worker, mac: FOREIGN_MAC }, { ...camera, mac: UNKNOWN_MAC }),
      plain: [`Телефон далеко от офиса, а пишет на серый адрес ${PLAN.cameraAddress}. В интернете такая посылка не доедет никуда.`, `В туннеле у телефона есть свой адрес, ${PLAN.vpnClient}: его выдали специально для VPN.`],
      notes: { fromMac: 'За провайдером нам его не видно', toMac: 'Камера не рядом, спросить некого' },
      winbox: { path: 'WireGuard, вкладка Peers', note: 'Allowed Address — какой адрес внутри туннеля принадлежит этому человеку. В v6 тот же адрес пишут в PPP > Secrets.' },
      page: peers(),
    },
    {
      id: 'wrapped',
      title: 'Посылку запирают в другую и отправляют роутеру',
      path: ['phone', 'provider', 'router'],
      parcel: { name: 'Туннель', from: { ...phoneEnd, mac: MAC.isp }, to: { ...routerEnd, mac: MAC.routerWan }, inside: 'Заперто: что внутри, видно только на концах' },
      plain: ['Снаружи обычные белые адреса: телефон и роутер. Такая посылка доедет откуда угодно.', 'Провайдер видит, что они разговаривают, и сколько. О камере он не знает ничего.'],
      winbox: { path: 'IP > Firewall, вкладка Filter Rules', note: `Нужна одна открытая дверь: input, udp, Dst. Port ${PLAN.wireguardPort}. Без верного ключа за ней молчат.` },
      page: peers(),
    },
    {
      id: 'open',
      title: 'Роутер отпирает и достаёт посылку для камеры',
      path: ['router'],
      parcel: request({ ...worker, mac: MAC.isp }, { ...camera, mac: MAC.routerWan }),
      plain: ['Ключ подошёл, внутри оказалась та самая посылка. Дальше она идёт по обычным правилам: маршрут, потом Firewall в цепочке forward.', 'Чужой с неверным ключом не получил бы даже отказа.'],
      notes: { fromMac: 'Остался от внешней посылки', toMac: 'Остался от внешней посылки' },
      winbox: { path: 'WireGuard, вкладка Peers', note: 'Last Handshake — сколько прошло с последнего удачного рукопожатия. Пусто или 00:00:00 — туннеля не было.' },
      page: peers('matched'),
    },
    {
      id: 'to-camera',
      title: 'Камера видит гостя из соседней сети',
      path: ['router', 'camera'],
      continues: 'open',
      parcel: request({ ...worker, mac: MAC.routerLan }, { ...camera, mac: MAC.camera }),
      plain: [`Для камеры отправитель — ${PLAN.vpnClient}. Это не её сеть, поэтому отвечать она будет через шлюз.`, 'Если у камеры не вписан шлюз, туннель поднимется, а картинки не будет.'],
      winbox: { path: 'IP > DHCP Server, вкладка Networks', note: 'Gateway для устройств офиса. Без него они отвечают только соседям.' },
      page: peers(),
    },
    {
      id: 'answer',
      title: 'Ответ уходит к роутеру',
      path: ['camera', 'router'],
      parcel: response({ ...camera, mac: MAC.camera }, { ...worker, mac: MAC.routerLan }),
      plain: [`Роутер знает: сеть ${PLAN.vpnNetwork.split('/')[0]} живёт за туннелем. Для него это ещё один интерфейс, как порт или мост.`],
      winbox: { path: 'IP > Routes', note: `Строка с сетью туннеля появилась сама вместе с адресом ${PLAN.vpnGateway} на его интерфейсе.` },
      page: peers(),
    },
    {
      id: 'back',
      title: 'И снова запертая посылка',
      path: ['router', 'provider', 'phone'],
      parcel: { name: 'Туннель', from: { ...routerEnd, mac: FOREIGN_MAC }, to: { ...phoneEnd, mac: FOREIGN_MAC }, inside: 'Заперто: ответ едет обратно' },
      plain: ['Адрес телефона роутер узнал из первой посылки. Поэтому сотруднику хватает любого интернета, даже мобильного с серым адресом.', 'Белый адрес нужен только одной стороне.'],
      winbox: { path: 'WireGuard, вкладка Peers', note: 'Rx и Tx растут — данные идут в обе стороны. Растёт только Tx — ответов нет.' },
      page: peers(),
    },
    {
      id: 'done',
      title: 'Телефон открыл посылку: картинка на месте',
      path: ['phone'],
      parcel: response({ ...camera, mac: FOREIGN_MAC }, { ...worker, mac: FOREIGN_MAC }),
      plain: ['Для телефона всё выглядит так, будто он подключён к офисному Wi-Fi.', 'Закрыл VPN — и офисная сеть снова не видна ни ему, ни тому, кто нашёл бы этот телефон без пароля.'],
      winbox: { path: 'WireGuard, вкладка Peers', note: 'Потерялся телефон — выключи его строку, и ключ перестанет подходить. Остальных это не заденет.' },
      page: peers(),
    },
  ],
}
