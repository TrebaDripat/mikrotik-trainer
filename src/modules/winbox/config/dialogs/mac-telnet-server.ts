import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import { listOptions } from '../iface-lists'

interface MacTelnetDraft {
  macTelnet: string
}

/** Настройка одна на роутер, открывают её кнопкой в окне MAC Server. */
export const macTelnetServerDialog = defineDialog<MacTelnetDraft>({
  id: 'mac-telnet-server',
  title: () => 'MAC Telnet Server',
  about: 'Вход в текстовую консоль роутера по MAC-адресу, без IP. Сам разговор не шифруется.',
  tabs: [
    {
      id: 'server',
      label: 'Server',
      fields: [{ kind: 'select', key: 'macTelnet', label: 'Allowed Interface List', options: listOptions, hint: `С каких интерфейсов пускать. none — ни с каких, ${PLAN.lanList} — только из своей сети, all — отовсюду.` }],
    },
  ],
  create: ({ config }) => ({ macTelnet: config.macAccess.macTelnet }),
  load: (_itemId, { config }) => ({ macTelnet: config.macAccess.macTelnet }),
  save: ({ macTelnet }, { config }) => ({ config: { ...config, macAccess: { ...config.macAccess, macTelnet } }, itemId: 'mac-telnet-server' }),
})
