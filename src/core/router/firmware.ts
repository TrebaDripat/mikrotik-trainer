import type { Firmware, RosVersion } from './types'

/** Номера версий для показа: с какой ученик начинает и какая лежит на сервере обновлений. */
export const RELEASES: Record<RosVersion, { old: string; fresh: string }> = {
  v6: { old: '6.49.17', fresh: '6.49.18' },
  v7: { old: '7.20.4', fresh: '7.20.6' },
}

/** Какая RouterOS работает сейчас: скачанная, но не установленная ещё не в счёт. */
export const runningVersion = ({ system }: Firmware, version: RosVersion): string => (system === 'new' ? RELEASES[version].fresh : RELEASES[version].old)

/** Какой загрузчик работает сейчас и какой стоит в очереди. */
export const bootVersions = (firmware: Firmware, version: RosVersion): { current: string; upgrade: string } => ({
  current: firmware.boot === 'new' ? RELEASES[version].fresh : RELEASES[version].old,
  // Новая версия загрузчика приезжает внутри новой RouterOS.
  upgrade: runningVersion(firmware, version),
})
