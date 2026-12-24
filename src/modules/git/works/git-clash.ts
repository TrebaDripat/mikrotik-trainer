import type { Machine } from '@/core/shell'
import { all, any, did, saw, type LearnDef } from '@/shared/bench'
import { BASE, folderText, PRICES, repoOf, shopLaptop, SHOP_DIR, tipOf } from '../story'

const start = () =>
  shopLaptop({
    past: [
      ...BASE,
      { branch: 'sale', message: 'Сервер за 299', author: 'Илья', hoursAgo: 20, files: { 'prices.yml': PRICES.replace('340', '299') } },
      { branch: 'main', message: 'Сервер теперь 360', hoursAgo: 3, files: { 'prices.yml': PRICES.replace('340', '360') } },
    ],
  })

const pending = (m: Machine) => repoOf(m)?.pending ?? null
const marked = (m: Machine) => /^(<{7}|={7}|>{7})/m.test(folderText(m, 'prices.yml'))
/** Слияние закончено: в истории стоит коммит с двумя родителями. */
const merged = (m: Machine) => pending(m) === null && tipOf(m)?.parents.length === 2
const ABORTED = 'Слияние отменено, всё как до него. Чтобы попробовать снова, набери `git merge sale`.'

export const work: LearnDef<Machine> = {
  id: 'git-clash',
  kind: 'learn',
  intro: 'Поставщик поднял цену, и в `main` кружка «Сервер» уже стоит 360. А Илья в ветке `sale` поставил на неё же 299 к акции. Сейчас Git спросит, кто прав. Это не поломка, а вопрос.',
  start,
  steps: [
    {
      id: 'look',
      ask: 'Посмотри, где ветки разошлись',
      why: '`--graph` рисует линии прямо в терминале, `--all` показывает все ветки, а не только твою.',
      commands: ['git log --oneline --graph --all'],
      done: all(saw('Сервер за 299'), saw('Сервер теперь 360')),
      saw: 'Звёздочка — коммит, палочки — линии между ними, всё как на картинке. Обе ветки выросли из одного места, и в каждой поправлена одна и та же строка.',
    },
    {
      id: 'merge',
      ask: 'Влей `sale` в `main`',
      why: 'Если бы правили разные строки, Git справился бы сам. Здесь строка одна, а цены две, и выбирать за тебя он не станет.',
      commands: ['git merge sale'],
      done: ({ state }) => pending(state)?.kind === 'merge',
      saw: '[[merge-conflict|Конфликт]]: `CONFLICT` и имя файла. Git остановился на полпути и ждёт. Ничего не потеряно: обе цены он записал прямо в файл.',
    },
    {
      id: 'markers',
      ask: 'Открой файл и найди обе цены',
      why: 'Сначала `git status`: он перечислит спорные файлы. Потом читаем сам файл.',
      commands: ['git status', 'cat prices.yml'],
      done: any(saw('<<<<<<<'), did(/\bnano\b.*prices/)),
      saw: 'От `<<<<<<< HEAD` до `=======` стоит твоя версия, от `=======` до `>>>>>>> sale` чужая. Остальные строки Git соединил сам.',
      slip: ({ state }) => (pending(state) === null ? ABORTED : null),
    },
    {
      id: 'solve',
      ask: 'Оставь одну цену и сотри метки',
      why: 'Какая верна, знает не Git, а тот, кто отвечает за цены. Марина говорит: на время акции 299. Лишнюю цену и все три строки с метками убираем.',
      commands: ['nano prices.yml'],
      file: { path: `${SHOP_DIR}/prices.yml`, text: PRICES.replace('340', '299'), notes: [{ line: 1, text: 'Одна цена вместо двух, и ни одной строки с метками.' }] },
      done: ({ state }) => !marked(state) && /Сервер»: \d+/.test(folderText(state, 'prices.yml')) && tipOf(state) !== null && (pending(state) !== null || merged(state)),
      saw: 'В файле снова одна цена и ни одной метки. Но Git ещё считает его спорным: о том, что всё решено, ему надо сказать.',
      slip: ({ state, ran }) => (pending(state) === null && !merged(state) ? ABORTED : ran.some(({ line }) => /git (add|commit)/.test(line)) && marked(state) ? 'В файле остались строки с метками. Git их примет, а программа на них сломается: сначала поправь файл.' : null),
    },
    {
      id: 'add',
      ask: 'Скажи Git, что файл готов',
      why: 'При слиянии `git add` значит «здесь я разобрался». После него `git status` перестанет ругаться и подскажет, что осталось.',
      commands: ['git add prices.yml', 'git status'],
      done: (now) => merged(now.state) || (pending(now.state)?.conflicts.length === 0 && !marked(now.state) && saw('All conflicts fixed')(now)),
      saw: '`All conflicts fixed but you are still merging`: спорных файлов больше нет, осталось закончить слияние коммитом.',
      slip: ({ state }) => (pending(state) === null && !merged(state) ? ABORTED : null),
    },
    {
      id: 'finish',
      ask: 'Закончи слияние',
      why: 'Подпись у коммита слияния уже готова, `--no-edit` с ней соглашается.',
      commands: ['git commit --no-edit'],
      done: ({ state }) => merged(state),
      saw: 'Две линии сошлись в одном кружке. В истории остались обе правки, и видно, кто и как их соединил.',
      slip: ({ state }) => (pending(state) === null && !merged(state) ? ABORTED : null),
    },
  ],
  outro: [
    'Конфликт — это вопрос «какую строку оставить». Отвечают на него правкой файла, потом `git add` и `git commit`.',
    'Всё запуталось — `git merge --abort` вернёт файлы к виду до слияния. Это можно делать сколько угодно раз.',
    'Чем чаще вливают, тем мельче споры. Ветка на день расходится с `main` на пару строк, ветка на месяц — на сотни.',
  ],
}
