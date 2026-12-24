import { reboot } from '@/core/router/steps/care'
import { defineDialog } from '../../engine/define'

export const rebootDialog = defineDialog<object>({
  id: 'reboot',
  standard: { ok: 'Yes', cancel: 'No', apply: false },
  title: () => 'Reboot',
  about: 'Перезагрузка роутера. Настройки не теряются, а интернет на это время пропадает у всех.',
  winbox4: 'То же место: System > Reboot.',
  width: 300,
  tabs: [
    {
      id: 'question',
      label: 'Question',
      stub: 'Роутер переспрашивает, точно ли перезагрузиться. В жизни это минута-другая без интернета, поэтому в офисе ждут вечера.',
    },
  ],
  create: () => ({}),
  save: (_draft, { config }) => ({ config: reboot(config), itemId: 'reboot' }),
})
