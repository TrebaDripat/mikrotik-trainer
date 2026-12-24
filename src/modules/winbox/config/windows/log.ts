import { routerLog } from '@/core/router/log'
import { useApp } from '@/store'
import type { WindowDef } from '../../engine/types'

export const logWindow: WindowDef = {
  id: 'log',
  title: 'Log',
  size: { w: 780, h: 420 },
  about: 'Журнал: что происходило с роутером и кто менял настройки. Свежее внизу. Живёт он в памяти, после перезагрузки начинается заново, поэтому важное отправляют на другой компьютер. Красные строки читай первыми.',
  winbox4: 'Тот же пункт Log.',
  tabs: [
    {
      id: 'log',
      label: 'Log',
      list: {
        columns: [
          { id: 'n', label: '#', width: 34, align: 'right' },
          { id: 'time', label: 'Time', width: 130 },
          { id: 'buffer', label: 'Buffer', width: 54 },
          { id: 'topics', label: 'Topics', width: 124 },
          { id: 'message', label: 'Message', width: 362 },
        ],
        // История правок лежит рядом с настройками и меняется вместе с ними, поэтому отдельно на неё не подписываемся.
        rows: ({ config, version }) =>
          routerLog([...useApp.getState().past, config], version, new Date()).map(({ id, time, topics, message, bad }, index) => ({
            id,
            invalid: bad,
            cells: { n: String(index), time, buffer: 'memory', topics, message },
          })),
        buttons: [{ id: 'freeze', label: 'Freeze', run: { stub: 'Замораживает список: новые строки перестают сдвигать ту, которую читаешь. В настоящем WinBox это галочка.' } }],
      },
    },
  ],
}
