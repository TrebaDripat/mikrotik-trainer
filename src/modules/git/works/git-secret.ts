import { folderFiles, statusOf } from '@/core/git'
import { ancestors } from '@/core/git/history'
import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { APP, BASE, folderText, ilyaLaptop, readTip, repoOf, SHOP_DIR, shopLaptop } from '../story'

const PASSWORD = 'kruzhka-2027'
const ENV = `DATABASE_URL=postgresql://shop:${PASSWORD}@10.0.0.11:5432/shop\n`
const READS = `import os\n\nDATABASE_URL = os.environ["DATABASE_URL"]\n\n\n${APP}`

function start(): Machine {
  const past = [...BASE, { message: 'Адрес базы', author: 'Илья', hoursAgo: 1, files: { 'app.py': READS, '.env': ENV } }]
  return ilyaLaptop(shopLaptop({ past, shared: BASE.length }))
}

/** Пароль лежит хоть в одном коммите, который уйдёт на сервер вместе с ветками. */
const inHistory = (m: Machine) => {
  const repo = repoOf(m)
  return repo !== undefined && [...ancestors(repo.commits, Object.values(repo.branches))].some((id) => Object.values(repo.commits[id]!.files).some((text) => text.includes(PASSWORD)))
}
const onForge = (m: Machine) => m.forge !== null && [...ancestors(m.forge.commits, Object.values(m.forge.branches))].some((id) => Object.values(m.forge!.commits[id]!.files).some((text) => text.includes(PASSWORD)))
const ignored = (m: Machine) => {
  const repo = repoOf(m)
  return repo !== undefined && statusOf(repo, folderFiles(m, SHOP_DIR)).ignored.includes('.env')
}

export const work: FixDef<Machine> = {
  id: 'git-secret',
  kind: 'fix',
  start,
  known: ['Ты за ноутбуком Ильи. В последнем коммите две вещи: нужная правка в `app.py` и файл `.env` с паролем.', 'Без `.env` программа на этом ноутбуке не запустится, в папке он нужен.', 'На сервер коммит не отдавали.'],
  checks: [
    { text: 'В последней версии проекта пароля нет', ok: (m) => !Object.values(repoOf(m)?.commits[repoOf(m)!.branches.main ?? '']?.files ?? {}).some((text) => text.includes(PASSWORD)) },
    { text: 'Файл с паролем остался в папке, программа запускается', ok: (m) => folderText(m, '.env').includes(PASSWORD) },
    { text: 'Git больше не возьмёт его даже случайно', ok: ignored },
    { text: 'Нужная правка из того же коммита цела', ok: (m) => readTip(m, 'app.py', 'main').includes('os.environ') },
  ],
  careless: (m) =>
    onForge(m)
      ? 'Пароль уже на сервере, его могли забрать. Теперь чистить историю мало: сначала меняют сам пароль.'
      : inHistory(m)
        ? 'В последней версии файла нет, но в прошлом коммите пароль лежит как лежал. Его покажет `git show HEAD~1` любому, кто заберёт проект. Пока история только у тебя, её можно исправить: `git reset --soft origin/main` и собрать коммит заново.'
        : null,
  hints: [
    'Новый коммит с удалением не поможет: снимок с паролем останется в истории. Но на сервер ничего не ушло, поэтому последний коммит можно переделать.',
    '`git rm --cached .env` уберёт файл из индекса и оставит его в папке. А строка `.env` в файле `.gitignore` не даст добавить его снова.',
    'По порядку: `git rm --cached .env`, `echo .env >> .gitignore`, `git add .gitignore`, `git commit --amend --no-edit`. Последняя команда заменит прошлый коммит новым.',
  ],
  debrief: {
    cause: 'Скорее всего, набрали `git add .`: он берёт всё, что лежит в папке. Коммит — это снимок, и пароль попал в него целиком. Удаление новым коммитом убрало бы файл из последней версии, но не из прошлой.',
    path: [
      '`git show --stat`: какие файлы попали в последний коммит.',
      '`git status`: `ahead of \'origin/main\' by 1 commit` значит, что коммит ещё только у тебя.',
      '`git rm --cached .env` и строка `.env` в `.gitignore`: файл остаётся в папке, но Git его больше не видит.',
      '`git add .gitignore` и `git commit --amend --no-edit`: на месте старого коммита новый, уже без пароля. Прежний ещё полежит в `git reflog` этого ноутбука, но на сервер он не уедет.',
    ],
    prevent: 'Файл `.gitignore` заводят в первый день, раньше первого пароля, а перед коммитом смотрят `git status`. Если коммит с паролем уже на сервере, порядок другой: сначала меняют сам пароль, он утёк, и только потом чистят историю.',
    lesson: 'secrets-store',
  },
  solution: ['git show --stat', 'git rm --cached .env', 'echo .env >> .gitignore', 'git add .gitignore', 'git commit --amend --no-edit', 'git status'],
}
