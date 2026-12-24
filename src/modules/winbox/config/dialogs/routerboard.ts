import { bootVersions, RELEASES } from '@/core/router/firmware'
import type { Ctx } from '../../engine/types'
import { defineDialog } from '../../engine/define'

const MODEL = { v6: 'hAP ac^2', v7: 'hAP ax^2' }
const waiting = ({ config, version }: Ctx) => {
  const { current, upgrade } = bootVersions(config.firmware, version)
  return config.firmware.boot === 'old' && current !== upgrade
}

export const routerboardDialog = defineDialog<{ routerboard: boolean }>({
  id: 'routerboard',
  title: (_draft, { version }) => (version === 'v6' ? 'Routerboard' : 'RouterBOARD'),
  about: 'Само железо: модель, серийный номер и загрузчик. Загрузчик — маленькая программа, которая при включении запускает RouterOS. Обновляют его отдельно.',
  winbox4: 'То же место: System > RouterBOARD.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'check', key: 'routerboard', label: 'RouterBOARD', readOnly: true, hint: 'Стоит, если это настоящий роутер MikroTik, а не RouterOS на обычном компьютере.' },
        { kind: 'info', key: 'model', label: 'Model', value: (_draft, { version }) => MODEL[version], hint: 'Модель. На живом роутере здесь заводской код, по нему ищут инструкцию и файлы прошивки.' },
        { kind: 'closed', key: 'serial', label: 'Serial Number', hint: 'Серийный номер. Он же на наклейке снизу, пригодится для гарантии.' },
        { kind: 'closed', key: 'firmwareType', label: 'Firmware Type', hint: 'Для какого процессора сделан загрузчик.' },
        { kind: 'info', key: 'factory', label: 'Factory Firmware', value: (_draft, { version }) => RELEASES[version].old, hint: 'С каким загрузчиком роутер вышел с завода.' },
        { kind: 'info', key: 'current', label: 'Current Firmware', value: (_draft, { config, version }) => bootVersions(config.firmware, version).current, hint: 'Какой загрузчик работает сейчас.' },
        { kind: 'info', key: 'upgrade', label: 'Upgrade Firmware', value: (_draft, { config, version }) => bootVersions(config.firmware, version).upgrade, hint: 'Какой приехал вместе с RouterOS и ждёт. Числа одинаковые — делать нечего.' },
      ],
    },
  ],
  load: () => ({ routerboard: true }),
  locked: () => true,
  save: (_draft, { config }) => ({ config, itemId: 'routerboard' }),
  buttons: [
    {
      id: 'upgrade',
      label: 'Upgrade',
      hint: 'Поставить новый загрузчик в очередь. Работать он начнёт после перезагрузки.',
      enabled: waiting,
      run: { apply: (ctx) => (waiting(ctx) ? { ...ctx.config, firmware: { ...ctx.config.firmware, boot: 'staged' } } : ctx.config) },
    },
    { id: 'settings', label: 'Settings', run: { stub: 'Настройки загрузчика: с чего включаться, частота процессора. Без причины сюда не лезут.' } },
  ],
  status: (_draft, { config }) => [config.firmware.boot === 'staged' ? 'reboot required' : ''],
})
