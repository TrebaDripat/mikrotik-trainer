import type { RosVersion } from '@/core/router/types'
import { choose, defineQuest, look, ok, open, some } from '../engine/steps'
import type { Ctx, QuestDef } from '../engine/types'

const isMasquerade = ({ config }: Ctx) => some(config.nat, (rule) => rule.chain === 'srcnat' && rule.action === 'masquerade' && rule.outIfaceId === 'ether1' && !rule.disabled)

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
        goal: isMasquerade,
        mistake: ({ config }) =>
          some(config.nat, (rule) => rule.chain === 'srcnat' && !rule.disabled && (rule.action !== 'masquerade' || rule.outIfaceId !== 'ether1'))
            ? 'Правило есть, но в нём что-то не то. Открой его двойным щелчком и сверь Out. Interface и Action или удали красным минусом и начни заново.'
            : null,
        steps: [
          open('win:firewall/nat/btn:add', 'nat-rule', {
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
            tip: 'Если оставить поле пустым, роутер начнёт подменять адреса и внутри локальной сети. Работать будет, но в журналах все окажутся одним и тем же роутером.',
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
          look('see', 'win:firewall/nat/row:nat:1', {
            title: 'Найди строку masquerade',
            text: 'В списке должна стоять строка: masquerade, srcnat, а в колонке Out. Interface — ether1-wan. Когда кто-нибудь пойдёт в интернет, счётчик Packets начнёт расти.',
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
