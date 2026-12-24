import type { WindowDef } from '../../engine/types'

export const filesWindow: WindowDef = {
  id: 'files',
  title: 'File List',
  size: { w: 620, h: 280 },
  about: 'Файлы в памяти роутера. Сюда попадают резервные копии. Но копия, которая лежит только здесь, сгорит вместе с роутером, поэтому её скачивают к себе.',
  winbox4: 'Тот же пункт Files. Скачивает кнопка Download.',
  tabs: [
    {
      id: 'file',
      label: 'File',
      list: {
        collection: 'files',
        alwaysOn: true,
        columns: [
          { id: 'name', label: 'File Name', width: 210 },
          { id: 'type', label: 'Type', width: 90 },
          { id: 'size', label: 'Size', width: 80, align: 'right' },
          { id: 'created', label: 'Creation Time', width: 150 },
        ],
        rows: ({ config }) =>
          config.files.map((file) => ({ id: file.id, comment: file.comment, icon: 'row-plain', cells: { name: file.name, type: file.type, size: file.size, created: file.created } })),
        buttons: [
          { id: 'backup', label: 'Backup', run: { dialog: 'backup' }, hint: 'Сложить все настройки в один файл.' },
          { id: 'restore', label: 'Restore', run: { dialog: 'restore' }, hint: 'Вернуть настройки из копии.' },
          { id: 'upload', label: 'Upload...', run: { stub: 'Загрузить файл с компьютера на роутер. Ещё проще перетащить его мышкой прямо в это окно.' } },
        ],
      },
    },
    { id: 'cloud-backup', label: 'Cloud Backup', stub: 'Одна зашифрованная копия на серверах MikroTik. Удобно как запасной вариант, но свою копию у себя это не отменяет.' },
  ],
}
