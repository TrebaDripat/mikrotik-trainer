import type { WindowDef } from '../../engine/types'
import { isLastFull, LAST_FULL } from '../dialogs/user'
import { nameOf } from '../records'

export const usersWindow: WindowDef = {
  id: 'users',
  title: 'User List',
  size: { w: 620, h: 280 },
  about: 'Кто может войти в сам роутер и что ему там можно. На пустом роутере здесь один admin, и это имя знают все.',
  diff: 'В свежих v7 у пользователя есть ещё Inactivity Timeout: что делать, если админ отошёл от компьютера.',
  winbox4: 'То же место: System > Users. Вместо синего плюса — кнопка New.',
  tabs: [
    {
      id: 'users',
      label: 'Users',
      list: {
        collection: 'users',
        add: { dialog: 'user' },
        open: (rowId) => ({ dialog: 'user', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 130 },
          { id: 'group', label: 'Group', width: 90 },
          { id: 'allowedAddress', label: 'Allowed Address', width: 160 },
          { id: 'lastLoggedIn', label: 'Last Logged In', width: 150 },
        ],
        rows: ({ config }) =>
          config.users.map((user) => ({
            id: user.id,
            flags: user.disabled ? 'X' : '',
            comment: user.comment,
            disabled: user.disabled,
            icon: 'row-plain',
            cells: { name: user.name, group: user.group, allowedAddress: user.allowedAddress.join(', '), lastLoggedIn: '' },
          })),
        refuse: (rowId, operation, { config }) => (isLastFull(config, rowId) ? `Couldn't ${operation} User <${nameOf(config.users, rowId)}> - ${LAST_FULL} (6)` : null),
        buttons: [{ id: 'aaa', label: 'AAA', run: { stub: 'Проверять логины не здесь, а на общем сервере RADIUS. Нужно, когда роутеров десятки, а админов несколько.' } }],
      },
    },
    {
      id: 'groups',
      label: 'Groups',
      stub: 'Наборы прав. С завода их три. full — всё. write — менять настройки, но не пользователей. read — смотреть, но заодно он может перезагрузить роутер и увидеть пароли, поэтому для наблюдателя создают свою группу, поуже.',
    },
    { id: 'ssh-keys', label: 'SSH Keys', stub: 'Ключи вместо пароля для входа по ssh. Нужны тем, кто заходит в роутер скриптами.' },
    { id: 'ssh-private-keys', label: 'SSH Private Keys', stub: 'Ключи, с которыми сам роутер заходит на другие устройства по ssh.' },
    { id: 'active-users', label: 'Active Users', stub: 'Кто сидит в роутере прямо сейчас, с какого адреса и через что. Незнакомая строка — повод сразу менять пароли.' },
  ],
}
