import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import { listOptions } from '../iface-lists'

interface MacWinboxDraft {
  macWinbox: string
}

/** Настройка одна на роутер, открывают её кнопкой в окне MAC Server. */
export const macWinboxServerDialog = defineDialog<MacWinboxDraft>({
  id: 'mac-winbox-server',
  title: () => 'MAC WinBox Server',
  about: 'Вход в WinBox по MAC-адресу, без IP. Выручает, когда в адресах ошиблись и по IP роутер уже не открывается.',
  tabs: [
    {
      id: 'server',
      label: 'Server',
      fields: [{ kind: 'select', key: 'macWinbox', label: 'Allowed Interface List', options: listOptions, hint: `С каких интерфейсов пускать. ${PLAN.lanList} — только из своей сети: запасная дверь остаётся у тебя. all пускает и со стороны провайдера.` }],
    },
  ],
  create: ({ config }) => ({ macWinbox: config.macAccess.macWinbox }),
  load: (_itemId, { config }) => ({ macWinbox: config.macAccess.macWinbox }),
  save: ({ macWinbox }, { config }) => ({ config: { ...config, macAccess: { ...config.macAccess, macWinbox } }, itemId: 'mac-winbox-server' }),
})
