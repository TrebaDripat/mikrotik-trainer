import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import type { RouterConfig, RouterUser } from '@/core/router/types'
import { parseCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import { grey } from '../grey'
import { expected } from '../matcher'
import { plain } from '../options'
import { itemTitle, itemWhat, nameError } from '../records'

type UserDraft = Pick<RouterUser, 'name' | 'group' | 'password' | 'allowedAddress' | 'disabled'> & {
  confirmPassword: string
  /** Пароль вписывают только новому пользователю, у готового его меняет кнопка Password... */
  isNew: boolean
}

/** Последнего, кто может всё, роутер не отдаст: иначе в него никто не вошёл бы с полными правами. */
export function isLastFull({ users }: RouterConfig, itemId: string | null): boolean {
  const full = users.filter((user) => user.group === 'full' && !user.disabled)
  return full.length === 1 && full[0]?.id === itemId
}
export const LAST_FULL = 'user is last one with full access permissions'

const NAME = /^(?![.-])[A-Za-z0-9_.#@-]*[A-Za-z0-9]$/

export const userDialog = defineDialog<UserDraft>({
  id: 'user',
  title: (_draft, { config }, itemId) => itemTitle('User', config.users, itemId),
  collection: 'users',
  without: (itemId, { config }) => ['copy', ...(isLastFull(config, itemId) ? (['disable'] as const) : [])],
  about: 'Один человек, который может войти в роутер: имя, права и пароль. К Wi-Fi и интернету эти пользователи отношения не имеют.',
  winbox4: 'То же место: System > Users. Поля те же, кнопка Password стоит в полосе справа.',
  tabs: [
    {
      id: 'user',
      label: 'User',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя для входа. Латинские буквы и цифры, из знаков годятся точка, дефис, подчёркивание. Лучше своё для каждого админа: тогда в журнале видно, кто заходил.' },
        { kind: 'select', key: 'group', label: 'Group', options: () => plain('full', 'read', 'write'), hint: 'Что ему можно. full — всё. write — менять настройки, но не пользователей. read — смотреть; при этом перезагрузить роутер и увидеть пароли он тоже может.' },
        { kind: 'multi', key: 'allowedAddress', label: 'Allowed Address', hint: `С каких адресов ему можно войти. Пусто — с любых. Пример: ${PLAN.lanNetwork}. Заполняют после того, как вход под этим именем проверен.` },
        grey('lastLoggedIn', 'Last Logged In', '', 'Когда он заходил в последний раз. Незнакомая дата — повод сменить пароль.'),
        { kind: 'divider', key: 'line-1', versions: ['v7'] },
        grey('inactivityTimeout', 'Inactivity Timeout', '00:10:00', 'Через сколько минут без движения считать, что человек отошёл от компьютера.', ['v7']),
        grey('inactivityPolicy', 'Inactivity Policy', 'none', 'Что тогда сделать: none — ничего, logout — закрыть вход, lockscreen — снова спросить пароль.', ['v7']),
        { kind: 'divider', key: 'line-2' },
        { kind: 'text', key: 'password', label: 'Password', secret: true, when: (draft) => draft.isNew, hint: 'Пароль от самого роутера. RouterOS примет и пустой, поэтому следить за длиной приходится самому: от 12 знаков.' },
        { kind: 'text', key: 'confirmPassword', label: 'Confirm Password', secret: true, when: (draft) => draft.isNew, hint: 'Тот же пароль ещё раз. Защита от опечатки: увидеть её под точками нельзя.' },
      ],
    },
  ],
  create: () => ({ name: '', group: '', password: '', confirmPassword: '', allowedAddress: [], disabled: false, isNew: true }),
  load: (itemId, { config }) => {
    const user = findItem(config, 'users', itemId)
    if (!user) return null
    const { name, group, allowedAddress, disabled } = user
    return { name, group, allowedAddress, disabled, password: '', confirmPassword: '', isNew: false }
  },
  validate: (draft, { config }, itemId) => {
    const what = itemWhat('User', config.users, itemId)
    if (draft.allowedAddress.some((net) => parseCidr(net) === null)) return expected('Allowed Address', 'ip address')
    const wrongName = nameError('User', config.users, itemId, draft.name)
    if (wrongName) return wrongName
    if (!NAME.test(draft.name.trim())) return `Couldn't ${what} - name can contain only letters, numbers and _ . # - @ (6)`
    if (draft.group === '') return `Couldn't ${what} - missing value(s) of argument(s) group (6)`
    if (draft.isNew && draft.password !== draft.confirmPassword) return `Couldn't ${what} - passwords do not match (6)`
    return isLastFull(config, itemId) && draft.group !== 'full' ? `Couldn't ${what} - ${LAST_FULL} (6)` : null
  },
  save: (draft, { config }, itemId) => {
    const fields = { name: draft.name.trim(), group: draft.group, allowedAddress: draft.allowedAddress }
    if (itemId !== null) return { config: updateItem(config, 'users', itemId, fields), itemId }
    const id = nextId(config, 'users')
    return { config: addItem(config, 'users', { ...fields, id, password: draft.password, disabled: draft.disabled, comment: '' }), itemId: id }
  },
  buttons: [
    {
      id: 'password',
      label: 'Password...',
      enabled: (_ctx, _draft, itemId) => itemId !== null,
      run: { stub: 'Окно с полями New Password и Confirm Password: новый пароль этому пользователю. Старый узнать нельзя, его только заменяют. В тренажёре проще удалить пользователя и создать заново.' },
    },
  ],
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
