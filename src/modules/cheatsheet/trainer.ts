import { goToModule } from '@/app/navigation'
import type { RosVersion } from '@/core/router/types'
import { useApp } from '@/store'

/** Окна тренажёра WinBox, которые шпаргалка умеет открывать, и их вкладки. */
export const TRAINER_WINDOWS = {
  interfaces: ['interface'],
  bridge: ['bridge', 'ports', 'vlans'],
  addresses: [],
  'dhcp-client': [],
  'dhcp-server': ['dhcp', 'networks', 'leases'],
  firewall: ['filter', 'nat'],
  pool: [],
  routes: [],
  wireless: ['wifi-interfaces', 'security-profiles'],
  wifi: ['wifi', 'configuration', 'channel', 'security', 'datapath'],
  ping: [],
  log: [],
} as const satisfies Record<string, readonly string[]>

type Windows = typeof TRAINER_WINDOWS
export type TrainerWindowId = keyof Windows

/** Ссылка на окно. Опечатку в id окна или вкладки ловит TypeScript. */
export type TrainerLink = { [W in TrainerWindowId]: { window: W; tab?: Windows[W][number] } }[TrainerWindowId]

/** Окна, которые есть только в одной версии RouterOS. */
export const ONLY_IN: Partial<Record<string, RosVersion>> = { wireless: 'v6', wifi: 'v7' }

/** Переключить версию так, как это делает сам тренажёр: диалоги и окна прошлой версии закрываются. */
export function setTrainerVersion(version: RosVersion) {
  const app = useApp.getState()
  if (app.version === version) return
  app.setVersion(version)
  app.setWindows((windows) => windows.filter((w) => w.kind === 'window' && !ONLY_IN[w.defId]))
}

/** Открыть окно в тренажёре. version - версия, для которой написан путь; без неё остаётся выбранная сейчас. */
export function openInTrainer(link: TrainerLink, version?: RosVersion) {
  if (version) setTrainerVersion(version)
  useApp.getState().requestWindow(link.window, link.tab)
  goToModule('winbox')
}
