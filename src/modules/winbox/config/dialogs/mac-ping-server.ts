import { defineDialog } from '../../engine/define'

interface MacPingDraft {
  macPing: boolean
}

/** Настройка одна на роутер, открывают её кнопкой в окне MAC Server. */
export const macPingServerDialog = defineDialog<MacPingDraft>({
  id: 'mac-ping-server',
  title: () => 'MAC Ping Server',
  about: 'Отвечать ли на ping по MAC-адресу. Войти через него нельзя, только узнать, что роутер жив.',
  tabs: [
    {
      id: 'server',
      label: 'Server',
      fields: [{ kind: 'check', key: 'macPing', label: 'MAC Ping Server Enabled', hint: 'Списка интерфейсов здесь нет, только «да» или «нет». Без галочки роутер и сам не сможет проверить соседа по MAC-адресу. В рабочей сети её обычно снимают.' }],
    },
  ],
  create: ({ config }) => ({ macPing: config.macAccess.macPing }),
  load: (_itemId, { config }) => ({ macPing: config.macAccess.macPing }),
  save: ({ macPing }, { config }) => ({ config: { ...config, macAccess: { ...config.macAccess, macPing } }, itemId: 'mac-ping-server' }),
})
