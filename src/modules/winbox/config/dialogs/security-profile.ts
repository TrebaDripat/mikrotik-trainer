import type { Cipher, SecurityProfile, WlanAuth } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { plain } from '../options'
import { freeName, itemTitle, itemWhat, nameError } from '../records'
import { loadItem, saveItem, WINBOX4_DIALOG } from '../wifi-common'

type ProfileDraft = Omit<SecurityProfile, 'id'>

const AUTH: WlanAuth[] = ['WPA PSK', 'WPA2 PSK', 'WPA EAP', 'WPA2 EAP']
const CIPHERS: Cipher[] = ['aes ccm', 'tkip']
const KIND = 'Security Profile'

export const securityProfileDialog = defineDialog<ProfileDraft>({
  id: 'security-profile',
  title: (_draft, { config }, itemId) => itemTitle(KIND, config.securityProfiles, itemId),
  collection: 'securityProfiles',
  without: () => ['disable'],
  about: 'Пароль и способ защиты под одним именем. Сам по себе профиль ничего не включает: его выбирают в настройках радио.',
  winbox4: WINBOX4_DIALOG,
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Название профиля, только для тебя. Бери такое, чтобы и через год понять, от какой сети пароль.' },
        {
          kind: 'select',
          key: 'mode',
          label: 'Mode',
          options: () => plain('dynamic keys', 'none', 'static keys optional', 'static keys required'),
          hint: 'none — сеть без пароля. dynamic keys — обычная защита: ключи шифрования роутер создаёт и меняет сам. static keys — древний WEP, его не используют.',
        },
        {
          kind: 'checks',
          key: 'authTypes',
          label: 'Authentication Types',
          options: plain(...AUTH),
          hint: 'Как проверять, свой ли пришёл. WPA2 PSK — один пароль на всех, подходит почти любому устройству. WPA PSK — старый и слабый. EAP — свой логин у каждого, для него нужен сервер.',
          diff: 'В v7 к ним добавился WPA3 PSK.',
        },
        { kind: 'checks', key: 'unicastCiphers', label: 'Unicast Ciphers', options: plain(...CIPHERS), hint: 'Шифр для разговора с каждым устройством отдельно. aes ccm — надёжный и быстрый. tkip нужен был самым первым устройствам с WPA.' },
        { kind: 'checks', key: 'groupCiphers', label: 'Group Ciphers', options: plain(...CIPHERS), hint: 'Шифр для пакетов, которые точка шлёт всем сразу. Ставят то же, что в Unicast Ciphers.' },
        { kind: 'text', key: 'wpaKey', label: 'WPA Pre-Shared Key', secret: true, when: (d) => d.authTypes.includes('WPA PSK'), hint: 'Пароль для старого WPA. Не короче 8 символов.' },
        {
          kind: 'text',
          key: 'wpa2Key',
          label: 'WPA2 Pre-Shared Key',
          secret: true,
          when: (d) => d.authTypes.includes('WPA2 PSK'),
          hint: 'Тот самый пароль от Wi-Fi, который вводят на телефоне. Не короче 8 символов.',
          diff: 'В v7 это поле Passphrase на вкладке Security.',
        },
        { kind: 'closed', key: 'supplicantIdentity', label: 'Supplicant Identity', hint: 'Имя, которым роутер представляется, когда сам входит в чужую сеть по логину. Точке доступа не нужно.' },
        { kind: 'closed', key: 'groupKeyUpdate', label: 'Group Key Update', hint: 'Как часто менять общий ключ. По умолчанию раз в 5 минут, трогать не нужно.' },
        { kind: 'closed', key: 'managementProtection', label: 'Management Protection', hint: 'Защита от поддельных команд «отключись от сети». Дома оставляют как есть.' },
        { kind: 'closed', key: 'managementProtectionKey', label: 'Management Protection Key', hint: 'Общий секрет для защиты из поля выше.' },
        { kind: 'closed', key: 'disablePmkid', label: 'Disable PMKID', hint: 'Не отправлять метку PMKID, по которой пробуют подобрать пароль. Длинный пароль защищает лучше.' },
      ],
    },
    { id: 'radius', label: 'RADIUS', stub: 'Проверка устройств и логинов на отдельном сервере. Нужна в больших сетях.' },
    { id: 'eap', label: 'EAP', stub: 'Вход по личному логину или сертификату вместо общего пароля.' },
    { id: 'static-keys', label: 'Static Keys', stub: 'Ключи для WEP. Его давно умеют взламывать, поэтому вкладку оставляют пустой.' },
  ],
  create: ({ config }) => ({
    name: freeName(config.securityProfiles, 'profile'),
    mode: 'none',
    authTypes: [],
    unicastCiphers: ['aes ccm'],
    groupCiphers: ['aes ccm'],
    wpaKey: '',
    wpa2Key: '',
    disabled: false,
    comment: '',
  }),
  load: (itemId, { config }) => loadItem(config, 'securityProfiles', itemId),
  validate: (draft, { config }, itemId) => {
    const badName = nameError(KIND, config.securityProfiles, itemId, draft.name)
    if (badName) return badName
    const fits = (key: string) => key.length >= 8 && key.length <= 64
    const what = itemWhat(KIND, config.securityProfiles, itemId)
    if (draft.authTypes.includes('WPA PSK') && !fits(draft.wpaKey)) return `Couldn't ${what} - WPA pre-shared key needs to be 8 to 64 characters (6)`
    if (draft.authTypes.includes('WPA2 PSK') && !fits(draft.wpa2Key)) return `Couldn't ${what} - WPA2 pre-shared key needs to be 8 to 64 characters (6)`
    return null
  },
  save: (draft, { config }, itemId) =>
    saveItem(config, 'securityProfiles', 'sec-profile', itemId, {
      ...draft,
      // Порядок галочек как на экране, а не как их нажимали.
      authTypes: AUTH.filter((type) => draft.authTypes.includes(type)),
      unicastCiphers: CIPHERS.filter((cipher) => draft.unicastCiphers.includes(cipher)),
      groupCiphers: CIPHERS.filter((cipher) => draft.groupCiphers.includes(cipher)),
    }),
})
