import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { APP, BASE, contains, ilyaLaptop, PRICES, readTip, repoOf, serverTip, shopLaptop, tipOf } from '../story'

const FIRST = 'Скидка своим'
const SECOND = 'Список постоянных'

function start(): Machine {
  const m = shopLaptop({
    past: [
      ...BASE,
      { message: FIRST, author: 'Илья', hoursAgo: 3, files: { 'app.py': `${APP}\n\ndef for_regular(price):\n    return price * 0.95\n` } },
      { message: SECOND, author: 'Илья', hoursAgo: 1, files: { 'regulars.txt': 'Оксана\nДанило\nВера\n' } },
    ],
    shared: BASE.length,
  })
  return ilyaLaptop(m)
}

const others = (m: Machine) => Object.keys(repoOf(m)?.branches ?? {}).filter((name) => name !== 'main')
/** Обе правки целы в одной ветке, даже если её коммиты сделаны заново. */
const kept = (m: Machine) => others(m).some((name) => contains(m, name, FIRST) && contains(m, name, SECOND) && readTip(m, 'app.py', name).includes('for_regular') && readTip(m, 'regulars.txt', name) !== '')

export const work: FixDef<Machine> = {
  id: 'git-wrong-branch',
  kind: 'fix',
  start,
  known: ['Ты за ноутбуком Ильи. Два последних коммита про скидку для постоянных покупателей.', 'Работа не закончена: в `main` ей пока рано, но и терять её нельзя.', 'Коллеги этих коммитов не видели.'],
  checks: [
    { text: 'В главной ветке снова то же, что на сервере', ok: (m) => !contains(m, 'main', FIRST) && !contains(m, 'main', SECOND) && tipOf(m, 'main') !== null && tipOf(m, 'main')?.id === serverTip(m) },
    { text: 'Обе правки целы и лежат в отдельной ветке', ok: kept },
    { text: 'На общий сервер в main ничего лишнего не попало', ok: (m) => m.forge?.commits[serverTip(m) ?? '']?.files['app.py'] === APP && m.forge.commits[serverTip(m)!]!.files['prices.yml'] === PRICES },
  ],
  hints: [
    'Ветка — это только метка на коммите. Сами коммиты уже сделаны и никуда не денутся, двигать нужно метки.',
    'Сначала закрепи работу новой меткой: `git branch regulars`. Она встанет на тот же коммит, где сейчас стоит `main`.',
    'Теперь верни `main` туда, где она на сервере: `git reset --hard origin/main`. Потом `git switch regulars`, и можно работать дальше.',
  ],
  debrief: {
    cause: 'Коммит попадает в ту ветку, на которой стоит `HEAD`. Здесь стояла `main`: приглашение в терминале говорило об этом, но взгляд за него не зацепился. Сами коммиты в порядке, не на месте только метка.',
    path: [
      '`git status`: `ahead of \'origin/main\' by 2 commits`. Значит, лишнее только у тебя, и историю можно менять.',
      '`git branch regulars` ставит вторую метку на последний коммит. С этой секунды работа в безопасности.',
      '`git reset --hard origin/main` возвращает `main` на то место, где она на сервере.',
      '`git switch regulars`: дальше работа идёт в своей ветке.',
    ],
    prevent: 'Перед первым коммитом смотри на имя ветки в приглашении. А общую `main` на сервере обычно закрывают: туда пускают только через [[pull-request|запрос на слияние]], и такой промах останавливается сам.',
    lesson: 'git-branches',
  },
  solution: ['git status', 'git branch regulars', 'git reset --hard origin/main', 'git switch regulars'],
}
