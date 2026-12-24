import type { RosVersion } from '@/core/router/types'
import { among, choose, create, defineQuest, look, ok, say } from '../engine/steps'
import type { QuestDef } from '../engine/types'
import { TURNED } from './shared'

const rules = among('win:firewall/nat', ({ config }) => config.nat, (rule) => {
  if (rule.not.length > 0) return TURNED
  return rule.chain === 'srcnat' && rule.action === 'masquerade' && rule.outIfaceId === 'ether1' ? null : 'Правило есть, но в нём что-то не то. Открой его двойным щелчком и сверь Chain, Out. Interface и Action.'
})

export const natQuest = (version: RosVersion): QuestDef =>
  defineQuest({
    id: 'nat',
    version,
    intro: 'Ноутбук уже получил адрес, но сайты не открываются. Его адрес 192.168.88.254 — «серый», в интернете по такому никто не ответит. Научим роутер подставлять вместо него свой белый адрес.',
    stages: [
      {
        id: 'rule',
        title: 'Правило masquerade',
        why: 'Одно правило на весь дом: всё, что выходит через ether1-wan, уходит в интернет от имени роутера.',
        goal: (ctx) => rules.good(ctx) !== undefined,
        mistake: say(rules.trouble),
        steps: [
          create('win:firewall/nat/btn:add', 'nat-rule', rules.trouble, {
            title: 'Создай правило NAT',
            text: 'Дорога такая: IP, потом Firewall, вкладка NAT и синий плюс. NAT — это отдел подмены адресов.',
            tip: 'Не перепутай вкладки: Filter Rules решает «пустить или нет», а NAT меняет адреса на пакете.',
          }),
          choose('nat-rule', 'chain', 'srcnat', {
            title: 'Chain: srcnat',
            text: 'src — это source, отправитель. Мы меняем обратный адрес на письме, которое выходит из дома, поэтому srcnat.',
            tip: 'dstnat нужен для обратной задачи: когда пакет приходит снаружи. До него дойдём в следующем квесте.',
          }),
          choose('nat-rule', 'outIfaceId', 'ether1', {
            title: 'Out. Interface: ether1-wan',
            text: 'Подменяем адрес только у пакетов, которые уходят к провайдеру. Out — значит «выходит через».',
            tip: 'Если оставить поле пустым, роутер подменит отправителя и у пакетов, которые идут внутрь сети. Работать будет, но камера увидит вместо всех посетителей один и тот же роутер.',
          }),
          choose('nat-rule', 'action', 'masquerade', {
            title: 'Action: masquerade',
            text: 'Вкладка Action отвечает на вопрос «что сделать». masquerade сам подставит тот белый адрес, который сейчас выдал провайдер.',
            tip: 'src-nat делает то же самое, но адрес надо вписать руками. Его берут, когда белый адрес постоянный.',
          }),
          ok('nat-rule', { title: 'Нажми OK', text: 'Правило сохранится и начнёт работать сразу, перезагрузка не нужна.' }),
        ],
      },
      {
        id: 'check',
        title: 'Проверка глазами',
        why: 'По одной строке списка видно, правильно ли собрано правило.',
        steps: [
          look('see', (s) => `win:firewall/nat/row:${rules.good(s)?.id ?? ''}`, {
            title: 'Найди строку masquerade',
            text: 'В списке должна стоять строка: masquerade, srcnat, а в колонке Out. Interface — ether1-wan. На живом роутере счётчик Packets начнёт расти, как только кто-нибудь пойдёт в интернет. В тренажёре он всегда 0.',
          }),
        ],
      },
    ],
    outro: [
      'srcnat — пакет выходит наружу, меняем отправителя.',
      'masquerade — «подставь адрес, который у тебя сейчас есть».',
      'Ответы отдельного правила не требуют: роутер помнит, кто спрашивал, и сам возвращает пакет нужному устройству.',
    ],
  })
