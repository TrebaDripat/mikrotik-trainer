import type { WifiAuth, WifiSecurity } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { plain } from '../options'
import { freeName, itemTitle, itemWhat, nameError } from '../records'
import { loadItem, saveItem, WINBOX4_DIALOG } from '../wifi-common'

type SecurityDraft = Omit<WifiSecurity, 'id'>

const AUTH: WifiAuth[] = ['WPA PSK', 'WPA2 PSK', 'WPA EAP', 'WPA2 EAP', 'WPA3 PSK', 'OWE', 'WPA3 EAP', 'WPA3 EAP 192']
const KIND = 'WiFi Security'

/** Самый короткий пароль. У одного WPA3 нижнего предела нет; без галочек, но с паролем, роутер сам берёт WPA2 PSK. */
function shortest({ authTypes, passphrase }: SecurityDraft): number {
  if (authTypes.includes('WPA PSK') || authTypes.includes('WPA2 PSK')) return 8
  if (authTypes.includes('WPA3 PSK')) return 1
  return authTypes.length === 0 && passphrase !== '' ? 8 : 0
}

export const wifiSecurityDialog = defineDialog<SecurityDraft>({
  id: 'wifi-security',
  title: (_draft, { config }, itemId) => itemTitle(KIND, config.wifiSecurities, itemId),
  collection: 'wifiSecurities',
  about: 'Пароль от Wi-Fi и способ защиты. Профиль начнёт работать, когда его выберут в Configuration или прямо в радио.',
  winbox4: WINBOX4_DIALOG,
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Название профиля, только для тебя. Телефоны его не видят.' },
        {
          kind: 'checks',
          key: 'authTypes',
          label: 'Authentication Types',
          optional: true,
          options: plain(...AUTH),
          hint: 'Как проверять, свой ли пришёл. WPA2 PSK понимают почти все устройства, WPA3 PSK — новые, его труднее взломать. Можно отметить оба. Если старое устройство не подключается, оставь один WPA2 PSK.',
          diff: 'В v6 в меню Wireless WPA3 нет.',
        },
        {
          kind: 'text',
          key: 'passphrase',
          label: 'Passphrase',
          optional: true,
          secret: true,
          hint: 'Пароль от Wi-Fi, который вводят на телефоне. Для WPA2 — не короче 8 символов.',
          diff: 'В v6 это поле называлось WPA2 Pre-Shared Key.',
        },
        { kind: 'closed', key: 'encryption', label: 'Encryption', hint: 'Шифр. Пусто — обычный AES, его понимают все.' },
        { kind: 'closed', key: 'wps', label: 'WPS', hint: 'Подключение по кнопке вместо пароля.' },
        { kind: 'closed', key: 'managementProtection', label: 'Management Protection', hint: 'Защита от поддельных команд «отключись от сети». Для WPA3 роутер включает её сам.' },
        { kind: 'closed', key: 'ft', label: 'FT', hint: 'Быстрый переход телефона между точками с одним именем сети. С одним роутером не нужен.' },
      ],
    },
  ],
  create: ({ config }) => ({ name: freeName(config.wifiSecurities, 'sec'), authTypes: [], passphrase: '', disabled: false, comment: '' }),
  load: (itemId, { config }) => loadItem(config, 'wifiSecurities', itemId),
  validate: (draft, { config }, itemId) => {
    const badName = nameError(KIND, config.wifiSecurities, itemId, draft.name)
    if (badName) return badName
    const least = shortest(draft)
    if (draft.passphrase.length >= least && draft.passphrase.length <= 63) return null
    return `Couldn't ${itemWhat(KIND, config.wifiSecurities, itemId)} - passphrase needs to be ${Math.max(least, 1)} to 63 characters (6)`
  },
  // Порядок галочек как на экране, а не как их нажимали.
  save: (draft, { config }, itemId) => saveItem(config, 'wifiSecurities', 'wifi-sec', itemId, { ...draft, authTypes: AUTH.filter((type) => draft.authTypes.includes(type)) }),
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
