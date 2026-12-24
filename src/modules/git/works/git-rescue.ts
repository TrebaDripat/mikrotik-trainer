import type { Machine } from '@/core/shell'
import { all, saw, type LearnDef } from '@/shared/bench'
import { after, BASE, contains, folderText, indexOf, onServer, PRICES, README, readTip, repoOf, serverTip, shopLaptop } from '../story'

const BAD = 'Скидка 50 %'
const LOCAL = 'Доставка в субботу'
const SALE = `${PRICES}\nСкидка на всё: 50 %\n`

/** Три беды сразу: испорченный файл в папке, лишний файл в индексе и неудачный коммит на сервере. */
function start(): Machine {
  const past = [...BASE, { message: BAD, author: 'Илья', hoursAgo: 5, files: { 'prices.yml': SALE } }, { message: LOCAL, hoursAgo: 1, files: { 'README.md': README.replace('2–3 дня', '2–3 дня, в субботу тоже') } }]
  return after(shopLaptop({ past, shared: past.length - 1, work: { 'prices.yml': SALE.replace('340', '34'), 'notes.txt': 'спросить у Марины про упаковку\n' } }), 'git add notes.txt')
}

const spoiled = (m: Machine) => /Сервер»: 34$/m.test(folderText(m, 'prices.yml'))

export const work: LearnDef<Machine> = {
  id: 'git-rescue',
  kind: 'learn',
  intro: 'В папке испорчена цена, в индекс попал твой черновик, а на сервере лежит неудачный коммит. На каждый случай своя команда. Выбирают её по тому, как далеко ушла правка.',
  start,
  steps: [
    {
      id: 'see',
      ask: 'Посмотри, что где лежит',
      why: 'Отменять вслепую опасно. `git status` покажет обе полки, а рядом в скобках подскажет команды.',
      commands: ['git status'],
      done: all(saw('Changes to be committed'), saw('Changes not staged for commit')),
      saw: 'Сверху то, что войдёт в коммит: `notes.txt`, ему там не место. Ниже испорченный `prices.yml`. В скобках Git сам пишет, какой командой это вернуть.',
    },
    {
      id: 'folder',
      ask: 'Выбрось правку, которой нет ни в индексе, ни в коммите',
      why: 'В цене потерялся ноль. `git restore` возьмёт файл из индекса, а там он ещё правильный.',
      commands: ['git diff', 'git restore prices.yml'],
      done: ({ state }) => folderText(state, 'prices.yml') === SALE,
      saw: 'Файл снова такой, как в последнем коммите. Обратной дороги здесь нет: чего не было в коммите, того Git не помнит. Поэтому сначала `git diff`, потом `git restore`.',
    },
    {
      id: 'index',
      ask: 'Убери черновик из индекса',
      why: 'Файл хороший, просто ему не место в коммите. С `--staged` команда трогает только полку, а не сам файл.',
      commands: ['git restore --staged notes.txt'],
      done: ({ state }) => !('notes.txt' in indexOf(state)) && folderText(state, 'notes.txt') !== '',
      saw: 'Файл цел и снова лежит на первой полке. Сдвинулась только отметка.',
      slip: ({ state }) => (folderText(state, 'notes.txt') === '' ? 'Черновик пропал вместе с отметкой. Ключ `--staged` трогает только полку, а файл бережёт: начни задание заново и попробуй с ним.' : null),
    },
    {
      id: 'reset',
      ask: 'Сними последний коммит',
      why: 'Коммит про субботу сделан рано и на сервер не отдан, поэтому историю можно переписать. `HEAD~1` читается «на один раньше», `--hard` вернёт к тому виду и файлы.',
      commands: ['git reset --hard HEAD~1'],
      done: ({ state }) => !contains(state, 'main', LOCAL) && contains(state, 'main', BAD) && !spoiled(state),
      saw: 'Кружок побледнел: ни одна ветка на него больше не смотрит, а его правка пропала из папки. Без `--hard` коммит снялся бы, а правка осталась на полке «Папка».',
    },
    {
      id: 'reflog',
      ask: 'Верни его: он всё-таки нужен',
      why: '`git log` этот коммит уже не покажет. Но Git записывает каждое место, где стоял [[head|HEAD]], и по умолчанию хранит такие записи не меньше месяца.',
      commands: ['git reflog', 'git reset --hard HEAD@{1}'],
      done: ({ state }) => contains(state, 'main', LOCAL),
      saw: '`HEAD@{1}` значит «где `HEAD` стоял ход назад». Кружок снова яркий, правка вернулась. Пока работа закоммичена, потерять её почти невозможно.',
    },
    {
      id: 'revert',
      ask: 'Отмени коммит, который уже на сервере',
      why: 'Скидку 50 % уже забрали другие. Сотрёшь её у себя — у них она останется. `git revert` делает новый коммит, который вычитает старый.',
      commands: ['git log --oneline', 'git revert --no-edit HEAD~1'],
      done: ({ state }) => contains(state, 'main', BAD) && contains(state, 'main', LOCAL) && !readTip(state, 'prices.yml').includes('50 %'),
      saw: 'Появился коммит `Revert "Скидка 50 %"`. Старый остался на месте, история не переписана, а дополнена.',
      slip: ({ state }) => (!contains(state, 'main', BAD) ? 'Скидка пропала из истории, а на сервере она есть: копии разошлись. Верни всё через `git reflog` и возьми `git revert`.' : null),
    },
    {
      id: 'push',
      ask: 'Отдай исправление на сервер',
      why: 'После `git revert` история только выросла, поэтому сервер примет её без спора. После `git reset` он бы отказал.',
      commands: ['git push'],
      done: ({ state }) => onServer(state, BAD) && onServer(state, LOCAL) && serverTip(state) === repoOf(state)?.branches.main,
      saw: 'Принято. Илья заберёт отмену обычным `git pull` и даже не заметит, что что-то чинили.',
    },
  ],
  outro: [
    'Правка только в папке — `git restore`. В индексе — `git restore --staged`. В своём коммите, которого никто не видел, — `git reset`. На сервере — только `git revert`.',
    '`git reset --hard` стирает и то, что ещё не закоммичено. Перед ним всегда `git status`.',
    'Коммит пропал — сначала `git reflog`, паника потом.',
  ],
}
