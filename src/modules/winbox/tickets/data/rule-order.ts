import { moveBefore, updateItem } from '@/core/router/edit'
import { WAN_DROP_RULE } from '@/core/router/presets'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

/** accept для ответов в forward: выше него запрет и встал. */
const ANSWERS = 'filter:5'

export const ticket: TicketDef = {
  id: 'rule-order',
  base: 'vlan',
  breakIt: (config) => moveBefore(updateItem(config, 'filter', WAN_DROP_RULE, { comment: 'anti-hacker: drop all from WAN' }), 'filter', WAN_DROP_RULE, ANSWERS),
  known: [
    'Сайты не открываются ни у кого. Имена компьютеры узнают, а страница грузится вечно и обрывается по времени.',
    'Камера из дома тоже перестала открываться.',
    'В статье было написано: «поставьте запрет в самый верх, чтобы наверняка».',
    'Ничего не удаляли, только двигали.',
  ],
  solved: ['laptop-internet', 'phone-internet', 'guest-internet', 'outside-camera'],
  keep: ['router-internet', 'laptop-address', 'camera-address', 'guest-isolation'],
  careless: leftOpen,
  hints: () => [
    'Сам роутер в интернет выходит, проверь `Tools > Ping`. Значит, портится то, что идёт через него: цепочка `forward`.',
    'Ответ сайта тоже приходит со стороны провайдера. Открой `IP > Firewall > Filter Rules` и прочитай правила `forward` сверху вниз от лица такого ответа.',
    'Правило `anti-hacker` стоит выше `accept established,related,untracked` и ловит все ответы. Перетащи его ниже разрешения для камеры, туда, где заканчиваются правила `accept` в `forward`.',
  ],
  debrief: {
    cause: 'Запрет «всё со стороны провайдера» подняли выше правила, которое пропускает ответы. Firewall читает сверху вниз и останавливается на первом подходящем. Запрос уходил, сайт отвечал, а ответ роутер выбрасывал как непрошеного гостя. Само правило хорошее, ему просто не место наверху.',
    path: [
      '`Tools > Ping` из роутера отвечает, у людей пусто: проверяем `forward`.',
      '`IP > Firewall > Connections`: у разговоров есть S, ответ видели, но нет A. До человека он не дошёл.',
      '`Filter Rules`: первым в `forward` стоит `drop`. Перед ним обязано быть разрешение для established.',
    ],
    prevent: 'Порядок в каждой цепочке один: сначала ответы, потом мусор `invalid`, потом нужные разрешения и только в конце запрет. А двигать правила лучше под `Safe Mode` и сразу открывать сайт с обычного компьютера.',
    lesson: 'firewall',
  },
}
