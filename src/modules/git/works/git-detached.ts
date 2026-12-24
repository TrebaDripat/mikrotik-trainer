import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { after, APP, BASE, contains, currentBranch, hoursBefore, ilyaLaptop, PRICES, README, readTip, shopLaptop } from '../story'

const LOST = 'Округляю сумму'
const FIXED = APP.replace('sum(prices)', 'round(sum(prices), 2)')

/** Вчера Илья открыл старую версию, поправил её, сделал коммит и ушёл обратно на main. */
function start(): Machine {
  const m = shopLaptop({
    past: [
      ...BASE.slice(0, 2),
      { ...BASE[2]!, tag: 'v1.4.1' },
      { message: 'Пакет дошёл: 310', author: 'Илья', hoursAgo: 40, files: { 'prices.yml': PRICES.replace('290', '310') } },
      { message: 'Новый телефон', author: 'Илья', hoursAgo: 28, files: { 'README.md': README.replace('555-01-20', '555-01-99') } },
    ],
  })
  const looked = after(hoursBefore(ilyaLaptop(m), 18), 'git checkout v1.4.1', ['app.py', FIXED], `git commit -am "${LOST}"`, 'git switch main')
  return { ...looked, now: m.now }
}

const rounds = (text: string) => /round\(/.test(text)

export const work: FixDef<Machine> = {
  id: 'git-detached',
  kind: 'fix',
  start,
  known: ['Ты за ноутбуком Ильи. Вчера он открывал старую версию `v1.4.1`, чтобы сравнить её с новой.', 'Правка была в `app.py`: сумма заказа округлялась до копеек.', 'В `git log` её нет, в `git status` пусто.'],
  checks: [
    { text: 'Правка снова есть в главной ветке', ok: (m) => rounds(readTip(m, 'app.py', 'main')) },
    { text: 'Новые цены и телефон в ней тоже на месте', ok: (m) => readTip(m, 'prices.yml', 'main').includes('310') && readTip(m, 'README.md', 'main').includes('555-01-99') },
    { text: 'Вся прежняя история главной ветки цела', ok: (m) => contains(m, 'main', 'Новый телефон') && contains(m, 'main', 'Пакет дошёл: 310') },
  ],
  careless: (m) => (currentBranch(m) === null ? 'Ты сейчас стоишь не на ветке, а прямо на коммите. Следующая правка потеряется точно так же: вернись на `main`.' : null),
  hints: [
    'Коммит цел, просто до него не ведёт ни одна ветка, а `git log` ходит только по ним. Но Git записывает и другое: где побывал `HEAD`.',
    'Открой `git reflog`. Строка `commit:` со знакомой подписью и есть пропажа, номер стоит слева. Или просто `HEAD@{1}`: место, где `HEAD` был перед возвращением на `main`.',
    'Поставь на неё метку: `git branch rounding HEAD@{1}`. Потом влей: `git merge rounding --no-edit`.',
  ],
  debrief: {
    cause: 'Чтобы посмотреть старую версию, Илья перешёл прямо на коммит, а не на ветку. Git предупреждает об этом словами `detached HEAD`. Новый коммит встал на старую версию, а двигать было нечего: метки там нет. После `git switch main` дорога к нему пропала.',
    path: [
      '`git reflog`: ищи строку `commit:` прямо перед переходом на `main`.',
      '`git show HEAD@{1}`: проверь, что это та самая правка.',
      '`git branch rounding HEAD@{1}`: с меткой она уже не потеряется.',
      '`git merge rounding --no-edit` вливает её в `main`.',
    ],
    prevent: 'Смотреть старые версии можно сколько угодно. Но перед тем как что-то в них поправить, заведи ветку: `git switch -c имя`. Если в приглашении вместо имени ветки стоит номер коммита, ветки под тобой сейчас нет.',
    lesson: 'git-undo',
  },
  solution: ['git reflog', 'git branch rounding HEAD@{1}', 'git merge rounding --no-edit'],
}
