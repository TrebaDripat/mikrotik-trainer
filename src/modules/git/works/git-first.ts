import type { Machine } from '@/core/shell'
import { all, saw, type LearnDef } from '@/shared/bench'
import { folderText, historyOf, indexOf, plainFolder, PRICES, readTip, repoOf, SHOP_DIR, tipOf } from '../story'

const NEW_PRICES = PRICES.replace('340', '360')

export const work: LearnDef<Machine> = {
  id: 'git-first',
  kind: 'learn',
  intro: 'Марина прислала описание магазина и цены: два файла в папке `shop`. Завтра их поправят, послезавтра ещё раз. Заведём [[git]], чтобы к любой версии можно было вернуться.',
  start: plainFolder,
  steps: [
    {
      id: 'init',
      ask: 'Преврати папку в репозиторий',
      why: 'Пока это обычная папка, и `git status` ответит ошибкой. `git init` заведёт в ней историю.',
      commands: ['git status', 'git init'],
      done: ({ state }) => repoOf(state) !== undefined,
      saw: 'Внутри появилась скрытая папка `.git`: вся история будет жить в ней. А ошибка `not a git repository` на работе почти всегда значит, что ты не в той папке.',
    },
    {
      id: 'status',
      ask: 'Спроси Git, что он видит',
      why: 'Эту команду набирают чаще всех остальных. Она ничего не меняет, только говорит, что где лежит и что делать дальше.',
      commands: ['git status'],
      done: saw('Untracked files'),
      saw: '`Untracked files` — файлы, за которыми Git ещё не следит. `No commits yet`: сохранённых версий пока нет.',
    },
    {
      id: 'add',
      ask: 'Положи оба файла в индекс',
      why: 'Коммит собирают в два приёма. Сначала `git add` кладёт файлы на промежуточную полку, в [[staging-area|индекс]]. Так можно поправить пять файлов, а сохранить два.',
      commands: ['git add README.md prices.yml'],
      done: ({ state }) => ['README.md', 'prices.yml'].every((path) => path in indexOf(state)),
      saw: 'Файлы переехали на среднюю полку такими, какие они сейчас. Поправишь файл после `add` — новая правка в этот коммит уже не войдёт.',
    },
    {
      id: 'commit',
      ask: 'Сохрани первую версию',
      why: '[[commit|Коммит]] — снимок всего, что лежит в индексе, с подписью. Подпись пишут для того, кто через полгода спросит, зачем это поменяли.',
      commands: ['git commit -m "Описание и цены"'],
      done: ({ state }) => tipOf(state) !== null,
      saw: 'В скобках ветка `main`, пометка `root-commit` (самый первый) и начало номера, дальше подпись. Номер длинный, но первых семи знаков хватает везде. На картинке появился первый кружок.',
    },
    {
      id: 'edit',
      ask: 'Подними цену кружки «Сервер» до 360',
      why: 'Поставщик поднял цену. Файл правят как обычно, любым редактором: разницу Git заметит сам.',
      commands: ['nano prices.yml'],
      file: { path: `${SHOP_DIR}/prices.yml`, text: NEW_PRICES, notes: [{ line: 1, text: 'Было 340.' }] },
      done: ({ state }) => /Сервер»: 360/.test(folderText(state, 'prices.yml')),
      saw: 'Файл снова на первой полке. В папке уже 360, а в последнем коммите по-прежнему 340.',
    },
    {
      id: 'diff',
      ask: 'Посмотри, что поменялось',
      why: 'Перед коммитом свою правку перечитывают. `git diff` сравнивает папку с индексом: покажет всё, что ещё не отмечено.',
      commands: ['git diff'],
      done: all(saw(/^-Кружка «Сервер»: 340$/m), saw(/^\+Кружка «Сервер»: 360$/m)),
      saw: 'Строка с минусом — как было, с плюсом — как стало. Остальные строки не менялись, их показали, чтобы было видно место.',
      slip: ({ state, ran }) => (ran.length > 0 && readTip(state, 'prices.yml') !== indexOf(state)['prices.yml'] ? 'Файл уже в индексе, поэтому `git diff` молчит. Для индекса есть `git diff --staged`.' : null),
    },
    {
      id: 'second',
      ask: 'Сохрани вторую версию',
      why: 'Порядок тот же: сначала на полку, потом снимок. Одна правка — один коммит: такую историю легко читать и легко отменять.',
      commands: ['git add prices.yml', 'git commit -m "Сервер теперь 360"'],
      done: ({ state }) => /Сервер»: 360/.test(readTip(state, 'prices.yml')),
      saw: 'Второй кружок встал справа и связан с первым. Метка `main` переехала на него сама.',
      slip: ({ ran }) => (/no changes added to commit/.test(ran.at(-1)?.out ?? '') ? 'В индексе пусто, сохранять нечего. Сначала `git add prices.yml`.' : null),
    },
    {
      id: 'log',
      ask: 'Открой историю и последний коммит',
      why: '`git log` листает коммиты, `--oneline` ужимает каждый до строки. `git show` открывает один коммит целиком.',
      commands: ['git log --oneline', 'git show'],
      // Оба коммита видны в одном ответе, а правка последнего - построчно.
      done: all<Machine>(({ state, ran }) => ran.some(({ out }) => historyOf(state).every((id) => out.includes(id.slice(0, 7)))), saw(/^\+Кружка «Сервер»: 360$/m)),
      saw: 'Новое сверху. `git show` рассказал всё: кто, когда, зачем и какие строки. Цена 340 никуда не делась, она лежит в первом коммите, и к ней можно вернуться.',
    },
  ],
  outro: [
    'Правка проходит три места: папка, индекс, коммит. `git add` кладёт на полку, `git commit` сохраняет всё, что на ней стоит.',
    'Непонятно, что происходит, — набери `git status`. Он скажет, где что лежит и какой командой это двигать.',
    'Подпись коммита отвечает на вопрос «зачем». Что именно поменялось, и так видно в `git show`.',
  ],
}
