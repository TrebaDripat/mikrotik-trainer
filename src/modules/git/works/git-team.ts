import { colleaguePushes } from '@/core/git'
import type { Machine } from '@/core/shell'
import { any, saw, type LearnDef } from '@/shared/bench'
import { BASE, contains, onServer, PAGE, PRICES, README, repoOf, serverTip, shopLaptop } from '../story'

/** Илья отдал два коммита, пока ученик делал свой: сервер впереди, а ноутбук об этом ещё не знает. */
function start(): Machine {
  const m = shopLaptop({
    past: [...BASE, { message: 'Доставка в субботу', hoursAgo: 1, files: { 'README.md': README.replace('2–3 дня', '2–3 дня, в субботу тоже') } }],
    shared: BASE.length,
  })
  return colleaguePushes(m, [
    { message: 'Пакет дошёл: 310', author: 'Илья', hoursAgo: 2, files: { 'prices.yml': PRICES.replace('290', '310') } },
    { message: 'Картинки полегче', author: 'Илья', hoursAgo: 0.5, files: { 'index.html': PAGE.replace('mugs.png', 'mugs.webp') } },
  ])
}

const ILYA = 'Картинки полегче'
const known = (m: Machine) => repoOf(m)?.tracking['origin/main'] === m.forge?.branches.main
const erased = ({ state }: { state: Machine }) => (onServer(state, ILYA) ? null : 'На сервере больше нет коммитов Ильи: `--force` заменил общую историю твоей. На работе после этого просят прощения. Выйди и начни задание заново.')

export const work: LearnDef<Machine> = {
  id: 'git-team',
  kind: 'learn',
  intro: 'Общая `main` лежит на сервере, и вы с Ильёй оба отдаёте туда работу. Твоя правка уже закоммичена, осталось её отправить. Илья тем временем тоже не сидел без дела.',
  start,
  steps: [
    {
      id: 'status',
      ask: 'Проверь, что у тебя ещё не отдано',
      why: 'Коммит лежит только на твоём ноутбуке. Пока он не на сервере, для остальных его нет.',
      commands: ['git status'],
      done: saw(/ahead of 'origin\/main' by \d+ commit/),
      saw: '`ahead of \'origin/main\' by 1 commit`: у тебя на один коммит больше, чем на сервере. Это по старым сведениям: `git status` на сервер не ходит.',
    },
    {
      id: 'push',
      ask: 'Отдай свой коммит',
      why: '[[remote|Origin]] — так в Git обычно зовут общий сервер. `git push` отправит туда всё, чего там ещё нет.',
      commands: ['git push'],
      done: any<Machine>(saw('[rejected]'), ({ state }) => known(state)),
      saw: '`rejected`, и рядом причина: `fetch first`. На сервере уже есть коммиты, которых у тебя нет. Прими он твою `main` как есть, работа Ильи пропала бы, поэтому сервер отказал.',
      slip: erased,
    },
    {
      id: 'fetch',
      ask: 'Узнай, что нового на сервере',
      why: '`git fetch` только приносит новости: чужие коммиты и новое место метки `origin/main`. Твои файлы и ветку он не трогает, поэтому безопасен всегда.',
      commands: ['git fetch'],
      done: ({ state }) => known(state) && onServer(state, ILYA),
      saw: 'Фиолетовая дорожка пришла с сервера. Твоя `main` стоит где стояла: `git fetch` ничего не смешивает.',
      slip: erased,
    },
    {
      id: 'read',
      ask: 'Посмотри, что сделал Илья',
      why: 'Прежде чем соединять, полезно узнать, не правили ли вы одно и то же. Запись `main..origin/main` читается «чего у меня нет, а там есть».',
      commands: ['git log --oneline main..origin/main', 'git show origin/main'],
      done: any<Machine>(saw('mugs.webp'), ({ state }) => contains(state, 'main', ILYA)),
      saw: 'Илья поправил цену и картинки, ты описание. Файлы разные, спорить не о чем. Если бы строка была одна, дальше ждал бы конфликт.',
    },
    {
      id: 'pull',
      ask: 'Соедини его работу со своей',
      why: '`git pull` — это `git fetch` и сразу слияние. Истории разошлись, поэтому Git просит сказать, как их соединять. `--no-rebase` значит обычным слиянием.',
      commands: ['git pull --no-rebase'],
      done: ({ state }) => contains(state, 'main', ILYA) && contains(state, 'main', 'Доставка в субботу'),
      saw: 'Твоя линия и линия Ильи сошлись. Теперь в твоей копии есть всё, что было на сервере, и твоя правка сверху.',
      slip: (now) => (saw('Need to specify how to reconcile')(now) ? 'Git не стал гадать, как соединить две истории. Скажи прямо: `git pull --no-rebase`.' : erased(now)),
    },
    {
      id: 'again',
      ask: 'Отдай работу ещё раз',
      why: 'Теперь твоя история начинается со всего, что знает сервер. Терять ему нечего, отказывать тоже.',
      commands: ['git push'],
      done: ({ state }) => onServer(state, ILYA) && onServer(state, 'Доставка в субботу'),
      saw: 'Последняя строка `main -> main`: принято. На сервере и цена Ильи, и твоя доставка, верхний ряд снова совпал с нижним.',
      slip: (now) => (serverTip(now.state) === serverTip(now.before) ? null : erased(now)),
    },
  ],
  outro: [
    '`rejected` — не поломка, а защита чужой работы. Порядок всегда один: `git fetch`, посмотреть, `git pull`, `git push`.',
    '`git fetch` не меняет ничего в твоих файлах, `git pull` меняет.',
    'Ответ на вопрос «как соединять» можно записать один раз: `git config --global pull.rebase false` для слияния или `true` для ровной истории.',
    '`git push --force` в общую ветку стирает чужое. Если в своей ветке без него никак, берут `--force-with-lease`: он откажет, когда на сервере появилось незнакомые тебе коммиты.',
  ],
}
