import { addBackup } from '@/core/router/steps/care'
import type { RouterConfig } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { plain } from '../options'

interface BackupDraft {
  name: string
  password: string
  encryption: string
  dontEncrypt: boolean
}

function makeCopy(config: RouterConfig, { name, password, dontEncrypt }: BackupDraft): RouterConfig {
  // Без имени роутер складывает его сам: своё имя, дата и время.
  const auto = `${config.identity}-${config.ntp.enabled ? '20261224-1830' : '19700102-0314'}`
  return addBackup(config, name.trim().replace(/\.backup$/, '') || auto, password !== '' && !dontEncrypt)
}

export const backupDialog = defineDialog<BackupDraft>({
  id: 'backup',
  standard: { ok: false, apply: false },
  title: () => 'Backup',
  about: 'Складывает все настройки роутера в один файл: адреса, правила, пользователей, пароли. Файл появится в этом же списке.',
  winbox4: 'То же место: Files, кнопка Backup.',
  width: 300,
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя файла без расширения. Пусто — роутер сложит его из своего имени и даты.' },
        { kind: 'text', key: 'password', label: 'Password', secret: true, hint: 'Пароль к самому файлу. Без него копия лежит открытой: кто её скачал, тот прочитал все твои пароли. Забудешь пароль — копию уже не открыть.' },
        { kind: 'select', key: 'encryption', label: 'Encryption', options: () => plain('aes-sha256', 'rc4'), hint: 'Чем зашифровать файл. aes-sha256 — нормальный выбор, rc4 остался ради старых версий. Без пароля не шифрует ни тот, ни другой.' },
        { kind: 'check', key: 'dontEncrypt', label: "Don't Encrypt", hint: 'Не шифровать, даже если пароль вписан. Оставь пустой.' },
      ],
    },
  ],
  create: () => ({ name: '', password: '', encryption: 'aes-sha256', dontEncrypt: false }),
  // У настоящего окна кнопки Backup и Cancel. OK рисует рама тренажёра, и делает она то же самое.
  save: (draft, { config }) => ({ config: makeCopy(config, draft), itemId: 'backup' }),
  buttons: [{ id: 'backup', label: 'Backup', hint: 'Создать файл с копией.', run: { apply: ({ config }, draft) => makeCopy(config, draft), close: true } }],
})
