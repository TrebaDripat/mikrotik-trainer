import { matcherCells, matcherInvalid, RULE_COLUMNS } from '../matcher'
import type { WindowDef } from '../../engine/types'

export const firewallWindow: WindowDef = {
  id: 'firewall',
  title: 'Firewall',
  size: { w: 900, h: 330 },
  about: 'Здесь решают, что пропустить (Filter Rules) и какие адреса подменить (NAT). Правила читаются сверху вниз, срабатывает первое подходящее.',
  winbox4: 'То же место: IP > Firewall. Вместо синего плюса — кнопка New.',
  tabs: [
    {
      id: 'nat',
      label: 'NAT',
      list: {
        collection: 'nat',
        reorder: true,
        add: { dialog: 'nat-rule' },
        open: (rowId) => ({ dialog: 'nat-rule', itemId: rowId }),
        columns: RULE_COLUMNS,
        rows: (ctx) =>
          ctx.config.nat.map((rule, index) => ({
            id: rule.id,
            flags: rule.disabled ? 'X' : '',
            comment: rule.comment,
            disabled: rule.disabled,
            invalid: matcherInvalid(rule, ctx),
            icon: 'row-nat',
            cells: { ...matcherCells(rule, index, ctx), action: rule.action },
          })),
        buttons: [
          { id: 'reset-counters', label: 'Reset Counters', needsRow: true, run: { stub: 'Обнуляет счётчик выбранного правила. Удобно, чтобы проверить, срабатывает ли оно: обнулил, попробовал, посмотрел.' } },
          { id: 'reset-all-counters', label: 'Reset All Counters', run: { stub: 'Обнуляет счётчики всех правил в этой таблице.' } },
        ],
        empty: 'Пока пусто: роутер никому не подменяет адреса, поэтому из локальной сети в интернет не выйти.',
      },
    },
  ],
}
