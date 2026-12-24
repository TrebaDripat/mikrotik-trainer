import { ifaceById } from '@/core/router/edit'
import { parseSpeed, speedInWords } from '@/core/router/speed'
import type { RosVersion, SimpleQueue } from '@/core/router/types'
import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { targetName } from '../config/dialogs/simple-queue'
import { among, create, defineQuest, look, ok, say, type } from '../engine/steps'
import type { Ctx, QuestDef } from '../engine/types'

const LIST = 'win:queues/simple'
const GUESTS = PLAN.guestNetwork
const SPEED = PLAN.guestSpeed
const OPEN = 'Открой очередь двойным щелчком'

function queueMistake(queue: SimpleQueue, ctx: Ctx): string | null {
  const { target, uploadLimit, downloadLimit } = queue
  if (target !== GUESTS) {
    const name = targetName(ctx, target)
    if (inCidr(PLAN.laptopAddress, target) || target === 'bridge:1') return `В Target стоит ${name}, а это своя сеть: придержишь не гостей, а офис. ${OPEN} и впиши ${GUESTS}.`
    if (target === 'ether1') return `В Target стоит ${name}: под ограничение попадут все сразу. ${OPEN} и впиши ${GUESTS}.`
    if (ifaceById(ctx.config, target)) return `В Target стоит интерфейс ${name}. Так тоже делают, но здесь впиши сеть: ${GUESTS}. ${OPEN} и поправь.`
    if (inCidr(target, GUESTS)) return `В Target один адрес, ${name}, а гостей много, и адреса у них разные. ${OPEN} и впиши всю сеть: ${GUESTS}.`
    return `В Target стоит ${name}, а гости живут в ${GUESTS}. Очередь их не увидит. ${OPEN} и поправь.`
  }
  for (const [side, text] of [['Target Upload', uploadLimit], ['Target Download', downloadLimit]] as const) {
    if (text === SPEED) continue
    const bits = parseSpeed(text) ?? 0
    if (bits === 0) return `В ${side} осталось unlimited: в эту сторону гости не ограничены. ${OPEN} и впиши ${SPEED}.`
    if (bits < 64_000) return `В ${side} стоит ${text}, а это ${speedInWords(bits)}: не откроется даже страница. Нужна буква M, мегабиты: ${SPEED}.`
    return `В ${side} стоит ${text}, а мы договорились на ${SPEED}. ${OPEN} и поправь.`
  }
  return null
}

const queues = among(LIST, ({ config }) => config.queues, queueMistake)

export const queueQuest = (version: RosVersion): QuestDef =>
  defineQuest({
    id: 'queue',
    version,
    intro: 'Канал в офисе один на всех. Гость в приёмной качает фильм, а у Марины в это время булькает звонок с клиентом. Роутер по умолчанию никого не придерживает: кто быстрее, тот и занял. Выделим гостям 10 мегабит на всех, остальное останется офису.',
    stages: [
      {
        id: 'queue',
        title: 'Очередь для гостей',
        why: 'Очередь — это вахтёр с секундомером. Пока гости в пределах своей скорости, он их не трогает, а лишние пакеты заставляет ждать.',
        goal: (ctx) => queues.good(ctx) !== undefined,
        mistake: say(queues.trouble),
        steps: [
          create(`${LIST}/btn:add`, 'simple-queue', queues.trouble, { title: 'Создай очередь', text: 'Queues — отдельный пункт в левом меню. Вкладка Simple Queues открыта сразу, нужен синий плюс.' }),
          type('simple-queue', 'name', PLAN.guestQueue, { title: `Name: ${PLAN.guestQueue}`, text: 'По имени очередь потом находят в списке. queue1 через полгода ни о чём не скажет.' }),
          type('simple-queue', 'target', GUESTS, {
            title: `Target: ${GUESTS}`,
            text: 'За кем следить. Это вся гостевая сеть: кто бы ни подключился к гостевому Wi-Fi, он окажется здесь.',
            tip: 'Лимит общий. Один гость получит все 10 мегабит, десять гостей поделят их между собой. Поровну каждому — это уже другой вид очереди, PCQ.',
          }),
          type('simple-queue', 'uploadLimit', SPEED, {
            title: `Target Upload: ${SPEED}`,
            text: 'Смотри глазами гостя, а не роутера. Upload — то, что гость отправляет: фото в облако, свой голос в звонке.',
            tip: `M — мегабиты. Напишешь просто 10, и это будет десять бит в секунду. А файл в 10 мегабайт на такой скорости идёт секунд восемь: в байте восемь бит.`,
          }),
          type('simple-queue', 'downloadLimit', SPEED, {
            title: `Target Download: ${SPEED}`,
            text: 'Download — то, что гость получает: видео, страницы, файлы. Канал забивает чаще всего именно оно.',
            tip: 'На живом роутере эти два поля стоят рядом, в строке Max Limit под заголовками Target Upload и Target Download.',
          }),
          ok('simple-queue', { title: 'Нажми OK', text: 'Работает сразу, переподключать гостей не нужно.' }),
        ],
      },
      {
        id: 'check',
        title: 'Проверка глазами',
        why: 'Очередь может стоять верно и не делать ничего. Поэтому смотрим не только на неё.',
        steps: [
          look('see', (s) => `${LIST}/row:${queues.good(s)?.id ?? ''}`, {
            title: `Найди строку ${PLAN.guestQueue}`,
            text: `В строке должны стоять Target ${GUESTS} и ${SPEED} в обеих колонках Max Limit. На живом роутере значок слева обычно меняет цвет: зелёный — запас есть, красный — гости упёрлись в потолок.`,
            tip: 'Очереди читаются сверху вниз, работает первая подходящая. Директору в гостевой сети нужна своя скорость? Его очередь ставят выше общей.',
          }),
          look('fasttrack', 'win:firewall/tab:filter', {
            title: 'Проверь, нет ли здесь FastTrack',
            text: 'На заводской настройке в Filter Rules есть правило с Action fasttrack connection. Оно пускает знакомые соединения короткой дорогой, мимо очередей, и гости качают на полной скорости. В этом роутере такого правила нет, всё в порядке.',
            tip: 'Нашлось у себя — выдели его и нажми красный крестик. Платишь за это процессором: роутер снова смотрит каждый пакет. Верхнюю строку special dummy rule не трогай, она появляется сама.',
          }),
        ],
      },
    ],
    outro: [
      'Target — за кем следим. Upload и Download считаются от него: отправил и получил.',
      'Одна очередь на сеть — один общий лимит на всех, кто в ней.',
      'Скорость пишут в битах: 10M — это десять мегабит, чуть больше мегабайта в секунду.',
      'Очередь стоит, а скорость не держит? Первым делом ищи fasttrack connection в Filter Rules, вторым — другую очередь выше этой.',
    ],
  })
