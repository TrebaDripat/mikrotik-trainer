import { runningVersion } from '@/core/router/firmware'
import type { RosVersion } from '@/core/router/types'
import type { WindowDef } from '../../engine/types'

/** В v6 система разрезана на куски внутри одного пакета, в v7 она цельная, а Wi-Fi приезжает отдельно. */
const PACKAGES: Record<RosVersion, string[]> = {
  v6: ['routeros-arm', 'system', 'dhcp', 'ppp', 'security', 'wireless'],
  v7: ['routeros', 'wifi-qcom'],
}

export const packagesWindow: WindowDef = {
  id: 'packages',
  title: 'Package List',
  size: { w: 660, h: 260 },
  about: 'Из каких пакетов собрана RouterOS и какая у них версия. Отсюда же её обновляют.',
  diff: 'В v6 внутри общего пакета видны части: system, dhcp, wireless. В v7 система одним куском, рядом только дополнения.',
  winbox4: 'То же место: System > Packages.',
  tabs: [
    {
      id: 'packages',
      label: 'Packages',
      list: {
        columns: [
          { id: 'name', label: 'Name', width: 160 },
          { id: 'version', label: 'Version', width: 100 },
          { id: 'scheduled', label: 'Scheduled', width: 180 },
        ],
        rows: ({ config, version }) =>
          PACKAGES[version].map((name) => ({
            id: name,
            icon: 'row-plain',
            cells: { name, version: runningVersion(config.firmware, version), scheduled: config.firmware.system === 'downloaded' && name.startsWith('routeros') ? 'scheduled for install' : '' },
          })),
        buttons: [
          { id: 'check-for-updates', label: 'Check For Updates', run: { dialog: 'check-for-updates' }, hint: 'Спросить у MikroTik, есть ли версия новее.' },
          { id: 'enable', label: 'Enable', run: { stub: 'Включает выключенный пакет. Сработает после перезагрузки.' } },
          { id: 'disable', label: 'Disable', run: { stub: 'Выключает пакет, не удаляя. Сработает после перезагрузки.' } },
          { id: 'uninstall', label: 'Uninstall', run: { stub: 'Удаляет дополнительный пакет. Основной удалить нельзя.' } },
          { id: 'unschedule', label: 'Unschedule', run: { stub: 'Передумать: отменяет то, что назначено на перезагрузку.' } },
          { id: 'downgrade', label: 'Downgrade', run: { stub: 'Поставить версию старше. Файл этой версии сначала загружают в Files.' } },
        ],
      },
    },
  ],
}
