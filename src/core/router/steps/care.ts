import { PLAN } from '@/shared/net/plan'
import { nextId } from '../edit'
import type { RouterStep } from '../presets'
import type { RouterConfig, RouterFile } from '../types'

/** Копия всех настроек одним файлом. Файл с таким же именем она заменяет. Дату ставят часы роутера: пока их не сверили, на них 1970 год. */
export function addBackup(config: RouterConfig, name: string, encrypted: boolean): RouterConfig {
  const file: RouterFile = {
    id: nextId(config, 'files'),
    name: `${name}.backup`,
    type: 'backup',
    size: '32.4 KiB',
    created: config.ntp.enabled ? '2026-12-24 18:30:00' : '1970-01-02 03:14:00',
    encrypted,
    disabled: false,
    comment: '',
  }
  return { ...config, files: [...config.files.filter((item) => item.name !== file.name), file] }
}

/** Перезагрузка: скачанная RouterOS устанавливается, загрузчик из очереди начинает работать. */
export const reboot = (config: RouterConfig): RouterConfig => ({
  ...config,
  firmware: { system: config.firmware.system === 'downloaded' ? 'new' : config.firmware.system, boot: config.firmware.boot === 'staged' ? 'new' : config.firmware.boot },
})

/** Квест 10: копия настроек, часы по сети, обновление RouterOS и загрузчика. */
export const careStep: RouterStep = (config) => ({
  ...addBackup(config, PLAN.backupName, true),
  ntp: { enabled: true, servers: [PLAN.ntpServer] },
  firmware: { system: 'new', boot: 'new' },
})
