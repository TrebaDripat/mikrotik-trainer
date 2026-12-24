import { ifaceById, updateItem } from '@/core/router/edit'
import { effectiveWifi } from '@/core/router/runtime'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

/** Пароль домашней сети, как бы его ни вписали. */
function homePassword(config: RouterConfig, version: RosVersion): string {
  const radio = ifaceById(config, version === 'v6' ? 'wlan1' : 'wifi1')
  if (radio?.kind === 'wlan') {
    const profile = config.securityProfiles.find((item) => item.id === radio.securityProfileId)
    return profile?.wpa2Key || (profile?.wpaKey ?? '')
  }
  return radio?.kind === 'wifi' ? (effectiveWifi(config, radio).security?.passphrase ?? '') : ''
}

/** Одни цифры или одна повторённая буква: такие пароли перебирают первыми. */
const isWeak = (password: string) => /^\d+$/.test(password) || /^(.)\1+$/.test(password) || /^(password|qwerty)/i.test(password)

export const ticket: TicketDef = {
  id: 'open-wifi',
  base: 'vlan',
  breakIt: (config, version) => (version === 'v6' ? updateItem(config, 'ifaces', 'wlan1', { securityProfileId: 'sec-profile:default' }) : updateItem(config, 'wifiConfigurations', 'wifi-cfg:1', { securityId: null })),
  known: [
    'Сеть Home-WiFi на чужом телефоне подключается сразу, без вопроса о пароле, и рядом с ней нет замочка.',
    'У части своих телефон с того дня сам не подключался. Нажали на сеть заново, пароль не спросили, и все успокоились.',
    'Гостевая сеть Guest-WiFi пароль спрашивает.',
    'На прошлой неделе переделывали настройки Wi-Fi, чтобы «ловило лучше».',
  ],
  solved: ['phone-internet'],
  keep: ['router-internet', 'laptop-address', 'laptop-internet', 'camera-address', 'outside-camera', 'guest-internet', 'guest-isolation'],
  careless: (config, version) => {
    const open = leftOpen(config, version)
    if (open) return open
    const password = homePassword(config, version)
    if (password === PLAN.guestPassword) return 'Теперь у офисной сети тот же пароль, что у гостевой. Его знает каждый, кто сидел в холле. Нужен свой.'
    return isWeak(password) ? 'Пароль есть, но такой подбирают первым. Возьми длинный: три-четыре случайных слова подойдут.' : null
  },
  hints: (version) =>
    version === 'v6'
      ? [
          'Пароль в этой версии живёт не в самой сети, а в отдельном профиле. Сеть только говорит, какой профиль взять.',
          'Открой `Wireless`, дважды щёлкни `wlan1` и на вкладке `Wireless` посмотри поле `Security Profile`. Потом сравни с гостевой сетью.',
          'У `wlan1` стоит профиль `default`, а в нём `Mode` none, то есть без пароля. Выбери в `Security Profile` профиль `home-wifi`.',
        ]
      : [
          'Пароль в этой версии живёт не в самой сети, а в отдельном профиле. Сеть берёт его через `Configuration`.',
          'Открой `WiFi > Configuration` и сравни две строки: домашнюю и гостевую. У какой из них не заполнено `Security`?',
          '`WiFi > Configuration`, `cfg-home`, вкладка `Security`: выбери в поле `Security` профиль `home-sec`.',
        ],
  debrief: {
    cause: 'Профиль с паролем цел, но офисная сеть перестала на него ссылаться. Без профиля точка доступа пускает всех. Для телефона сеть с паролем и открытая сеть с тем же именем — разные, поэтому часть устройств отвалилась. Люди подключились заново и забыли. А сосед в это время сидит в одной сети с камерой и бухгалтерией, и в эфире без шифрования всё слышно.',
    path: [
      'Нет замочка рядом с именем сети — пароля нет. Проверять роутер на поломку не нужно.',
      'Сравнить офисную и гостевую сети: одинаковые записи, отличается одно поле.',
      'Вернули профиль. Потом заглянули в `IP > DHCP Server > Leases`: нет ли там чужих имён.',
    ],
    prevent: 'После любой правки Wi-Fi забудь сеть на телефоне и подключись заново: пароль обязан спросить. Если сеть долго стояла открытой, заодно посмотри, не остались ли в ней чужие устройства.',
    lesson: 'wifi-password',
  },
}
