import { defineDialog } from '../../engine/define'

interface RestoreDraft {
  file: string
  password: string
}

/** Содержимого копии в тренажёре нет, поэтому восстановление здесь только показано. */
export const restoreDialog = defineDialog<RestoreDraft>({
  id: 'restore',
  standard: { ok: false, apply: false },
  title: () => 'Restore',
  about: 'Возвращает роутер к настройкам из копии. Копия заменяет всё целиком, поэтому то, что появилось после неё, пропадёт.',
  winbox4: 'То же место: Files, кнопка Restore.',
  width: 300,
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'select', key: 'file', label: 'Backup File', options: ({ config }) => config.files.filter((item) => item.type === 'backup').map(({ name }) => ({ value: name, label: name })), hint: 'Какую копию вернуть. Она должна лежать на роутере: если файл у тебя на компьютере, сначала загрузи его кнопкой Upload.' },
        { kind: 'text', key: 'password', label: 'Password', secret: true, hint: 'Пароль, с которым копию делали. С неверным роутер откажет.' },
      ],
    },
  ],
  create: ({ config }) => ({ file: config.files.findLast((item) => item.type === 'backup')?.name ?? '', password: '' }),
  save: (_draft, { config }) => ({ config, itemId: 'restore' }),
  buttons: [
    {
      id: 'restore',
      label: 'Restore',
      run: { stub: 'На живом роутере после этой кнопки он переспросит, перезагрузится и проснётся со старыми настройками. Копию возвращают на тот же роутер. На другой такой же она перенесёт и MAC-адреса портов: включишь оба в одну сеть — будут мешать друг другу. В тренажёре настройки возвращает кнопка Undo.' },
    },
  ],
})
