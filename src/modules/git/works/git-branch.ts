import type { Machine } from '@/core/shell'
import { saw, type LearnDef } from '@/shared/bench'
import { BASE, contains, currentBranch, README, readTip, repoOf, SHOP_DIR, shopLaptop, tipOf } from '../story'

const BANNER = `<div class="banner">Весна: третья кружка в подарок</div>
`

export const work: LearnDef<Machine> = {
  id: 'git-branch',
  kind: 'learn',
  intro: 'К выходным готовят акцию. Работы на пару дней, а рабочую версию магазина в это время могут попросить срочно поправить. Поэтому акцию делают в отдельной [[branch|ветке]].',
  start: () => shopLaptop({ past: BASE }),
  steps: [
    {
      id: 'look',
      ask: 'Посмотри, на какой ты ветке',
      why: 'Коммит всегда попадает в ту ветку, на которой стоишь. Поэтому сначала смотрят, где ты, и только потом работают.',
      commands: ['git branch'],
      done: saw(/^\* main/m),
      saw: 'Звёздочка стоит у текущей ветки. `main` — главная: то, что в ней, едет к покупателям. На картинке то же самое говорит жёлтая лента, а в терминале имя в скобках.',
    },
    {
      id: 'create',
      ask: 'Заведи ветку `sale` и перейди на неё',
      why: 'Ветка — это метка на коммите, а не копия папки. Поэтому она появляется мгновенно и ничего не весит. Ключ `-c` значит «создать».',
      commands: ['git switch -c sale'],
      done: ({ state }) => currentBranch(state) === 'sale',
      saw: 'На одном кружке теперь две метки, а лента «ты здесь» стоит у `sale`. Следующий коммит сдвинет её, а `main` останется на месте.',
    },
    {
      id: 'banner',
      ask: 'Сделай баннер и сохрани его',
      why: 'Новый файл сначала показывают Git через `git add`, потом коммитят. Всё это происходит в стороне от рабочей версии.',
      commands: ['nano banner.html', 'git add banner.html', 'git commit -m "Баннер акции"'],
      file: { path: `${SHOP_DIR}/banner.html`, text: BANNER },
      done: ({ state }) => readTip(state, 'banner.html', 'sale') !== '',
      saw: '`sale` уехала вперёд вместе с тобой, `main` осталась на прошлом коммите. Покупатели баннера пока не видят.',
      slip: ({ state }) => (currentBranch(state) === 'main' && readTip(state, 'banner.html') !== '' ? 'Коммит попал в `main`: ты стоишь на ней. Начни задание заново и сначала перейди на `sale`.' : null),
    },
    {
      id: 'back',
      ask: 'Вернись на `main` и посмотри в папку',
      why: 'При переключении Git меняет не только метку. Файлы в папке он делает такими, какими их помнит эта ветка.',
      commands: ['git switch main', 'ls'],
      done: ({ state, ran }) => currentBranch(state) === 'main' && ran.some(({ out }) => out.includes('README.md') && !out.includes('banner.html')),
      saw: 'Баннер пропал из папки, и это правильно: в `main` его ещё не было. Он лежит в коммите на ветке `sale` и вернётся, когда переключишься обратно.',
    },
    {
      id: 'urgent',
      ask: 'Срочно поправь телефон в `main`',
      why: 'Звонит Марина: в описании старый номер. Акция не готова, но ждать её не нужно. Ключ `-a` сам кладёт в индекс изменённые файлы, за которыми Git уже следит.',
      commands: ['nano README.md', 'git commit -am "Новый телефон"'],
      file: { path: `${SHOP_DIR}/README.md`, text: README.replace('555-01-20', '555-01-99'), notes: [{ line: 3, text: 'Было 555-01-20.' }] },
      done: ({ state }) => /555-01-99/.test(readTip(state, 'README.md', 'main')),
      saw: 'Теперь у истории две дорожки: у `main` свой новый коммит, у `sale` свой. Они выросли из одного места и друг о друге не знают.',
    },
    {
      id: 'merge',
      ask: 'Влей акцию в `main`',
      why: 'Баннер одобрили. [[merge|Вливают]] всегда в ту ветку, на которой стоят, так что сначала взгляни на ленту. `--no-edit` соглашается с готовой подписью.',
      commands: ['git merge sale --no-edit'],
      done: ({ state }) => readTip(state, 'banner.html', 'main') !== '' && /555-01-99/.test(readTip(state, 'README.md', 'main')) && contains(state, 'main', 'Баннер акции'),
      saw: 'Git соединил две линии новым коммитом, и в него входят обе. В `main` теперь и новый телефон, и баннер: правки были в разных местах, поэтому спорить не пришлось.',
    },
    {
      id: 'clean',
      ask: 'Убери метку `sale`',
      why: 'Ветка своё отработала. Старые метки копятся, и через год среди них ничего не найти.',
      commands: ['git branch -d sale'],
      done: ({ state }) => tipOf(state) !== null && !('sale' in (repoOf(state)?.branches ?? {})),
      saw: 'Исчезла только метка, а коммит с баннером остался в истории. Невлитую ветку `-d` удалить не даст: так Git бережёт от потери работы.',
    },
  ],
  outro: [
    'Ветка — метка на коммите. Новый коммит двигает только ту, на которой ты стоишь.',
    'Файлы в папке меняются сами, когда переключаешься. Пропавший файл чаще всего просто лежит в другой ветке.',
    'Если за это время в `main` ничего не прибавилось, Git не делает коммит слияния, а просто двигает метку вперёд. Он так и пишет: `Fast-forward`.',
    'В старых инструкциях стоит `git checkout` и `git checkout -b`. Для веток это то же, что `git switch` и `git switch -c`.',
  ],
}
