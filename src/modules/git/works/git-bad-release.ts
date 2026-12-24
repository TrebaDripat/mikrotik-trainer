import type { Past } from '@/core/git'
import { ancestors } from '@/core/git/history'
import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { APP, folderText, PAGE, PRICES, README, readTip, repoOf, serverText, serverTip, shopLaptop } from '../story'

const RULE = 'Скидка от трёх кружек: 10 %'
const CHECK = `#!/bin/bash
# Скидка от трёх кружек должна быть 10 %.
grep "10 %" prices.yml > /dev/null && echo "Скидка верна" && exit 0
echo "Скидка НЕВЕРНА"
exit 1
`

/** Файл цен по дням: каждая правка меняет одно место, и только одна из них заодно портит скидку. */
const prices = ({ packet = 290, server = 340, rule = RULE, delivery = 60 }) => `${PRICES.replace('290', String(packet)).replace('340', String(server))}
Доставка: ${delivery}
Самовывоз: 0

${rule}
`
const BROKEN = 'Скидка от 3 кружек: 1 %'

const PAST: Past[] = [
  { message: 'Скидка от трёх', author: 'Илья', hoursAgo: 25, tag: 'v1.4.1', files: { 'README.md': README, 'prices.yml': prices({}), 'index.html': PAGE, 'app.py': APP, 'check.sh': CHECK } },
  { message: 'Новый телефон', author: 'Илья', hoursAgo: 23, files: { 'README.md': README.replace('555-01-20', '555-01-99') } },
  { message: 'Пакет дошёл: 310', author: 'Илья', hoursAgo: 22, files: { 'prices.yml': prices({ packet: 310 }) } },
  { message: 'Картинки полегче', author: 'Илья', hoursAgo: 21, files: { 'index.html': PAGE.replace('mugs.png', 'mugs.webp') } },
  { message: 'Порядок в ценах', author: 'Илья', hoursAgo: 20, files: { 'prices.yml': prices({ packet: 310, rule: BROKEN }) } },
  { message: 'Доставка в субботу', hoursAgo: 19, files: { 'README.md': README.replace('555-01-20', '555-01-99').replace('2–3 дня', '2–3 дня, в субботу тоже') } },
  { message: 'Баннер весны', author: 'Илья', hoursAgo: 18, files: { 'banner.html': '<div class="banner">Весна</div>\n' } },
  { message: 'Доставка 70', author: 'Илья', hoursAgo: 17, files: { 'prices.yml': prices({ packet: 310, rule: BROKEN, delivery: 70 }) } },
  { message: 'Сервер теперь 360', author: 'Илья', hoursAgo: 2.5, files: { 'prices.yml': prices({ packet: 310, server: 360, rule: BROKEN, delivery: 70 }) } },
  { message: 'Цена с копейками', hoursAgo: 2, files: { 'app.py': APP.replace('sum(prices)', 'round(sum(prices), 2)') } },
  { message: 'Подпись картинки', author: 'Илья', hoursAgo: 1, files: { 'index.html': PAGE.replace('mugs.png', 'mugs.webp').replace('alt="Кружки"', 'alt="Три кружки"') } },
]

const start = () => shopLaptop({ past: PAST, shared: PAST.length })

const right = (text: string) => /Скидка от \S+ кружек: 10 %/.test(text)
/** Девять честных правок: каждая видна по своему следу в последней версии. */
const TRACES: [path: string, trace: string][] = [
  ['README.md', '555-01-99'],
  ['README.md', 'в субботу'],
  ['prices.yml', '310'],
  ['prices.yml', '360'],
  ['prices.yml', 'Доставка: 70'],
  ['index.html', 'mugs.webp'],
  ['index.html', 'Три кружки'],
  ['banner.html', 'Весна'],
  ['app.py', 'round('],
]

export const work: FixDef<Machine> = {
  id: 'git-bad-release',
  kind: 'fix',
  start,
  known: ['В понедельник утром выкатили `v1.4.1`, там скидка была верной.', 'После неё в `main` десять коммитов, и все уже на сервере.', 'Верна ли скидка, говорит скрипт: `bash check.sh`.'],
  checks: [
    { text: 'Скидка от трёх кружек снова 10 %', ok: (m) => right(folderText(m, 'prices.yml')) && right(readTip(m, 'prices.yml', 'main')) },
    { text: 'Остальные девять правок недели на месте', ok: (m) => TRACES.every(([path, trace]) => readTip(m, path, 'main').includes(trace)) },
    { text: 'Исправленная версия лежит на сервере, откуда её выкатят', ok: (m) => right(serverText(m, 'prices.yml')) },
  ],
  careless: (m, before) => {
    const old = serverTip(before)
    if (m.forge && old && !ancestors(m.forge.commits, [serverTip(m) ?? '']).has(old)) return 'Историю на сервере переписали, а её уже забрали другие: у них останутся старые коммиты. Плохую правку там отменяют новым коммитом, через `git revert`.'
    if (repoOf(m)?.bisect) return 'Поиск ещё не закрыт: ты стоишь на старом коммите. Набери `git bisect reset`.'
    return null
  },
  hints: [
    'Перечитывать десять коммитов подряд долго. Проверь тот, что посередине, и половина отпадёт сразу. Середину умеет выбирать `git bisect`.',
    'Начни так: `git bisect start`, `git bisect bad`, `git bisect good v1.4.1`. На каждой остановке запускай `bash check.sh` и отвечай `git bisect good` или `git bisect bad`.',
    'Git назовёт номер и подпись: `is the first bad commit`. Вернись через `git bisect reset`, отмени только этот коммит, `git revert --no-edit` и его номер, и отдай на сервер: `git push`.',
  ],
  debrief: {
    cause: 'Коммит «Порядок в ценах» должен был только переписать строку красивее, а заодно потерял ноль: 10 % превратились в 1 %. Подпись невинная, поэтому глазами её пропустили бы первой.',
    path: [
      '`git bisect start`, `git bisect bad`, `git bisect good v1.4.1`: сейчас плохо, в понедельник было хорошо.',
      'На каждой остановке `bash check.sh` и честный ответ, `git bisect good` или `git bisect bad`. Десять коммитов — четыре проверки.',
      '`git bisect reset`, потом `git show` с найденным номером: видно, какая строка испортилась. Когда скрипт сам умеет говорить «верно» и «неверно», весь поиск делает одна команда: `git bisect run bash check.sh`.',
      '`git revert --no-edit` с тем же номером и `git push`: остальные девять правок остаются на месте.',
    ],
    prevent: 'Такой скрипт, как `check.sh`, должен сам запускаться на каждую правку, ещё до выкатки: этим занят [[pipeline|конвейер]]. И держись правила «одна правка — один коммит»: тогда отменить можно только виноватое.',
    lesson: 'git-undo',
  },
  solution: [
    ...['bash check.sh', 'git bisect start', 'git bisect bad', 'git bisect good v1.4.1'],
    ...['bash check.sh', 'git bisect bad', 'bash check.sh', 'git bisect good', 'bash check.sh', 'git bisect bad', 'bash check.sh', 'git bisect good'],
    ...['git bisect reset', 'git revert --no-edit HEAD~6', 'bash check.sh', 'git push'],
  ],
}
