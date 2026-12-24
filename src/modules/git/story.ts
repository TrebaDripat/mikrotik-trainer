import { branchOf, colleaguePushes, gitLaptop, headId, repoFrom, type Past } from '@/core/git'
import { putRepo } from '@/core/git/disk'
import { ancestors } from '@/core/git/history'
import type { Commit, Files, Repo } from '@/core/git/types'
import { patchFile, runLine, textOf, withoutFiles, type Machine } from '@/core/shell'

/** Учебный проект: папка магазина, его прошлое и короткие вопросы к состоянию, которыми пользуются задания. */
export const SHOP_DIR = '/home/dev/shop'

export const README = `# Магазин кружек

Телефон: 555-01-20
Доставка: 2–3 дня
`
export const PRICES = `Кружка «Сервер»: 340
Кружка «Пакет дошёл»: 290
Кружка «Работает, не трогай»: 410
`
export const APP = `def total(prices):
    return sum(prices)
`
export const PAGE = `<body>
<h1>Кружки для тех, кто дежурит</h1>
<img src="mugs.png" alt="Кружки">
</body>
`

/** С этого начинается почти любое задание. Подписи короткие: на картинке под кружком места немного. */
export const BASE: Past[] = [
  { message: 'Описание и цены', author: 'Илья', hoursAgo: 122, files: { 'README.md': README, 'prices.yml': PRICES } },
  { message: 'Главная страница', author: 'Илья', hoursAgo: 97, files: { 'index.html': PAGE } },
  { message: 'Сумма заказа', author: 'Илья', hoursAgo: 49, files: { 'app.py': APP } },
]

/** Ноутбук с проектом. shared - сколько первых коммитов уже лежит на сервере, остальные ещё не отданы; без него сервера нет. */
export function shopLaptop({ past, shared, work }: { past: Past[]; shared?: number; work?: Files }): Machine {
  const m = gitLaptop({ past, forge: shared !== undefined, work, folder: SHOP_DIR })
  if (shared === undefined || !m.forge) return m
  const { commits, branches, tags } = repoFrom(past.slice(0, shared))
  const names = Object.keys(branches)
  const repo: Repo = { ...m.repos[SHOP_DIR]!, tracking: Object.fromEntries(names.map((name) => [`origin/${name}`, branches[name]!])), upstream: Object.fromEntries(names.map((name) => [name, `origin/${name}`])) }
  return putRepo({ ...m, forge: { ...m.forge, commits, branches, tags } }, SHOP_DIR, repo, 'dev')
}

/** Просто папка с двумя файлами: Git в ней ещё не заводили. */
export function plainFolder(): Machine {
  const m = gitLaptop({ past: [], work: { 'README.md': README, 'prices.yml': PRICES }, folder: SHOP_DIR })
  return { ...withoutFiles(m, `${SHOP_DIR}/.git`), repos: {} }
}

/** За ноутбуком Ильи: новые коммиты будут подписаны его именем. */
export const ilyaLaptop = (m: Machine): Machine => patchFile(m, '/home/dev/.gitconfig', (body) => body.replace('name = Dev', 'name = Илья').replace('dev@', 'ilya@'))

/** Прожить несколько команд при подготовке стенда. Пара - это правка файла: путь и новый текст. */
export function after(m: Machine, ...lines: (string | [path: string, text: string])[]): Machine {
  const done = lines.reduce((now, line) => (typeof line === 'string' ? runLine(now, line).state : patchFile(now, `${SHOP_DIR}/${line[0]}`, () => line[1])), m)
  return { ...done, now: m.now, history: [], last: 0 }
}

export const hoursBefore = (m: Machine, hours: number): Machine => ({ ...m, now: m.now - hours * 3_600_000 })

/** Свободный режим: ветка с акцией, свежая правка в main и Илья, который успел отдать своё. */
export function freeShop(): Machine {
  const m = shopLaptop({
    past: [
      ...BASE,
      { branch: 'sale', message: 'Баннер акции', hoursAgo: 26, files: { 'banner.html': '<div class="banner">Весна: третья кружка в подарок</div>\n' } },
      { branch: 'main', message: 'Новый телефон', hoursAgo: 4, files: { 'README.md': README.replace('555-01-20', '555-01-99') } },
    ],
    shared: BASE.length,
  })
  return colleaguePushes(m, [{ message: 'Пакет дошёл: 310', author: 'Илья', hoursAgo: 2, files: { 'prices.yml': PRICES.replace('290', '310') } }])
}

// ---------- вопросы к состоянию ----------

export const repoOf = (m: Machine): Repo | undefined => m.repos[SHOP_DIR]

export const currentBranch = (m: Machine): string | null => {
  const repo = repoOf(m)
  return repo ? branchOf(repo) : null
}

/** Последний коммит ветки, а без имени - тот, на котором стоят. */
export function tipOf(m: Machine, branch?: string): Commit | null {
  const repo = repoOf(m)
  const id = repo && (branch === undefined ? headId(repo) : repo.branches[branch])
  return (id && repo.commits[id]) || null
}

export const readTip = (m: Machine, path: string, branch?: string): string => tipOf(m, branch)?.files[path] ?? ''
export const folderText = (m: Machine, path: string): string => textOf(m, `${SHOP_DIR}/${path}`)
export const indexOf = (m: Machine): Files => repoOf(m)?.index ?? {}

/** Номера всех коммитов, до которых можно дойти от того места, где стоят. */
export const historyOf = (m: Machine): string[] => {
  const repo = repoOf(m)
  return repo ? [...ancestors(repo.commits, [headId(repo)])] : []
}

const has = (commits: Record<string, Commit>, from: string | undefined, message: string) => from !== undefined && [...ancestors(commits, [from])].some((id) => commits[id]!.message.startsWith(message))

/** Коммит с такой подписью есть в ветке. */
export function contains(m: Machine, branch: string, message: string): boolean {
  const repo = repoOf(m)
  return repo !== undefined && has(repo.commits, repo.branches[branch], message)
}
export const serverTip = (m: Machine, branch = 'main'): string | undefined => m.forge?.branches[branch]
export const onServer = (m: Machine, message: string, branch = 'main'): boolean => m.forge !== null && has(m.forge.commits, serverTip(m, branch), message)
export const serverText = (m: Machine, path: string): string => m.forge?.commits[serverTip(m) ?? '']?.files[path] ?? ''
