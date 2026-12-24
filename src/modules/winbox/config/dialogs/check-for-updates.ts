import { RELEASES, runningVersion } from '@/core/router/firmware'
import { routerReaches } from '@/core/sim/extra/router-care'
import type { RouterConfig } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import type { Ctx, Outcome } from '../../engine/types'
import { plain } from '../options'

interface UpdateDraft {
  channel: string
}

const CHANNELS = ['long-term', 'stable', 'testing', 'development']
/** Спрашивает сервер сам роутер, а не компьютер: ему нужны и интернет, и DNS. */
const online = (ctx: Ctx) => routerReaches(ctx, 'upgrade.mikrotik.com', { protocol: 'tcp', dstPort: 443 }).trouble === null
const fresh = ({ version }: Ctx) => RELEASES[version].fresh
const canGet = (ctx: Ctx, { channel }: UpdateDraft) => channel === 'stable' && ctx.config.firmware.system === 'old' && online(ctx)

const NO_ANSWER = 'ERROR: IPv4: could not resolve dns name (timeout)'
const get = (system: RouterConfig['firmware']['system']) => (ctx: Ctx): Outcome => (online(ctx) ? { ...ctx.config, firmware: { ...ctx.config.firmware, system } } : { error: NO_ANSWER })

function state(ctx: Ctx, { channel }: UpdateDraft): string {
  if (!online(ctx)) return NO_ANSWER
  if (channel !== 'stable') return ''
  return { old: 'New version is available', downloaded: 'Downloaded, please reboot router to upgrade it', new: 'System is already up to date' }[ctx.config.firmware.system]
}

export const checkForUpdatesDialog = defineDialog<UpdateDraft>({
  id: 'check-for-updates',
  standard: { cancel: false, apply: false },
  title: () => 'Check For Updates',
  about: 'Роутер сам спрашивает у MikroTik, есть ли версия новее, скачивает её и ставит.',
  winbox4: 'То же место: System > Packages, кнопка Check For Updates.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        {
          kind: 'select',
          key: 'channel',
          label: 'Channel',
          options: ({ version }) => plain(...CHANNELS, ...(version === 'v6' ? ['upgrade'] : [])),
          hint: 'Откуда брать версии. stable — обычный выбор. long-term — реже, только важные исправления. testing и development — для опытов, в офис их не ставят. В тренажёре ответит только stable.',
          diff: 'В v6 есть ещё канал upgrade: он ведёт на v7.',
        },
        { kind: 'info', key: 'installed', label: 'Installed Version', value: (_draft, { config, version }) => runningVersion(config.firmware, version), hint: 'Какая RouterOS работает сейчас.' },
        { kind: 'info', key: 'latest', label: 'Latest Version', value: (draft, ctx) => (draft.channel === 'stable' && online(ctx) ? fresh(ctx) : ''), hint: 'Какая лежит в выбранном канале. Бывает и старше твоей: тогда установка вернёт роутер назад.' },
        {
          kind: 'info',
          key: 'changelog',
          label: 'Changelog',
          value: (draft, ctx) => (draft.channel === 'stable' && online(ctx) ? `What's new in ${fresh(ctx)}:\n\n*) one line per change: area - what was fixed;\n!) important changes go first and look like this;` : ''),
          hint: 'Что изменилось. В тренажёре вместо списка образец, в жизни он на несколько экранов. Сначала ищи строки с «!» и слова про то, чем пользуешься: wifi, l2tp, bridge.',
        },
      ],
    },
  ],
  create: () => ({ channel: 'stable' }),
  save: (_draft, { config }) => ({ config, itemId: 'check-for-updates' }),
  buttons: [
    { id: 'download', label: 'Download', hint: 'Только скачать. Установится при следующей перезагрузке, время для неё выберешь сам.', enabled: canGet, run: { apply: get('downloaded') } },
    { id: 'download-install', label: 'Download&Install', hint: 'Скачать и сразу перезагрузиться. Интернета в это время не будет.', enabled: canGet, run: { apply: get('new') } },
  ],
  status: (draft, ctx) => [state(ctx, draft)],
})
