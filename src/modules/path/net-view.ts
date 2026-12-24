import type { LevelId } from '@/shared/lessons'
import { questInfo, type QuestId } from '@/shared/quests'
import { TICKETS } from '@/shared/tickets'
import { isPracticeDone } from './practice'
import type { Practice } from './types'
import { NET_ART } from './ui/RackArt'
import type { LevelWork, PathView } from './ui/view'

/** Какие квесты тренажёра продолжают ступень. */
const QUESTS_OF: Partial<Record<LevelId, QuestId[]>> = {
  start: ['base'],
  address: ['dhcp'],
  shield: ['nat', 'forward', 'secure'],
  wifi: ['wifi'],
  vlan: ['vlan'],
  vpn: ['vpn'],
  care: ['queue', 'care'],
}

const work = (practice: Practice, title: string, fix: boolean): LevelWork => ({ key: `${practice.to} ${practice.id}`, title, fix, practice, done: (state) => isPracticeDone(practice, state) })

export const NET_VIEW: PathView = {
  title: 'С нуля до администратора сетей',
  intro: 'Двенадцать ступеней: от «что такое сеть» до первого рабочего дня. В каждом уроке сначала беда из жизни, потом что это, почему так устроено и где искать в WinBox. Дальше то же самое руками.',
  ways: [
    { href: '#/packets', name: 'Теория пакетов', text: 'посмотреть, что летит по проводу' },
    { href: '#/subnets', name: 'Стенд', text: 'подвигать маску, перекрасить порты, сломать и починить' },
    { href: '#/winbox', name: 'Тренажёр WinBox', text: 'настроить роутер мышкой и закрыть заявки' },
    { href: '#/cheatsheet', name: 'Шпаргалка', text: 'словарь, порты и порядок действий под рукой' },
  ],
  works: (level) => [
    ...(QUESTS_OF[level] ?? []).map((id) => work({ to: 'quest', id, text: '' }, `Квест ${questInfo(id).number}. ${questInfo(id).title}`, false)),
    ...TICKETS.filter((ticket) => ticket.level === level).map((ticket) => work({ to: 'ticket', id: ticket.id, text: '' }, `Заявка: ${ticket.title}`, true)),
  ],
  art: NET_ART,
}
