/**
 * Два ноутбука и общий сервер. У каждого ноутбука две метки: main - своя ветка, origin/main - где был сервер
 * при последнем разговоре. Файлы здесь не спорят: ты и Илья правите разные места.
 */
export type Who = 'you' | 'ilya'
export type Joining = 'merge' | 'rebase'

export interface Commit {
  id: string
  /** Подпись в кружке: Т1, И1, М1. */
  name: string
  parents: string[]
  /** null - общее прошлое. */
  by: Who | null
  /** Время: у каждого коммита своя колонка, одинаковая на всех трёх рядах. */
  column: number
  lane: 0 | 1
}
export interface Copy {
  main: string
  origin: string
}
export interface World {
  commits: Record<string, Commit>
  /** Где main на сервере. */
  server: string
  copies: Record<Who, Copy>
  /** Кто и что набрал последним и что ответил Git. */
  last: { who: Who; line: string; out: string[] } | null
  told: string
}

export const COLUMNS = 9
const URL = 'git.shop.example:shop/shop.git'
const IDS = ['258c312', '280cdc7', '6810434', '137246c', 'd6b145d', '929f6ca', '7eb2a2d', 'ee6d581', '547a592']

const base = (id: string, name: string, parents: string[], by: Who | null, column: number, lane: 0 | 1): Commit => ({ id, name, parents, by, column, lane })
const [first = '', second = '', his = '', mine = ''] = IDS
export const START: World = {
  commits: {
    [first]: base(first, 'А', [], null, 0, 0),
    [second]: base(second, 'Б', [first], null, 1, 0),
    [his]: base(his, 'И1', [second], 'ilya', 2, 0),
    [mine]: base(mine, 'Т1', [second], 'you', 3, 1),
  },
  server: his,
  copies: { you: { main: mine, origin: second }, ilya: { main: his, origin: his } },
  last: null,
  told: 'Вы начали с одного места. Пока ты работаешь, Илья уже отдал свой коммит `И1` на сервер. Твой `origin/main` об этом не знает. Нажми `push`.',
}

/** Всё, до чего можно дойти от этого коммита назад, вместе с ним самим. */
export function reach(commits: Record<string, Commit>, id: string): Set<string> {
  const seen = new Set<string>()
  const queue = [id]
  while (queue.length > 0) {
    const at = queue.pop()!
    if (seen.has(at)) continue
    seen.add(at)
    queue.push(...commits[at]!.parents)
  }
  return seen
}
/** Какие коммиты есть на этом ноутбуке. */
export const known = (world: World, who: Who): Set<string> => new Set([...reach(world.commits, world.copies[who].main), ...reach(world.commits, world.copies[who].origin)])

/** Сколько своих коммитов ещё не отдано и сколько чужих не взято - по меткам этого ноутбука, как в git status. */
export function distance(world: World, who: Who): { ahead: number; behind: number } {
  const { main, origin } = world.copies[who]
  const [own, theirs] = [reach(world.commits, main), reach(world.commits, origin)]
  return { ahead: [...own].filter((id) => !theirs.has(id)).length, behind: [...theirs].filter((id) => !own.has(id)).length }
}

export const roomLeft = (world: World) => COLUMNS - Object.keys(world.commits).length

function grow(world: World, by: Who, parents: string[], name: string): { commits: World['commits']; id: string } {
  const column = Object.keys(world.commits).length
  const id = IDS[column]!
  const parent = world.commits[parents[0]!]!
  // Соединение возвращает обе линии на верхнюю дорожку, а разошедшийся коммит уходит на нижнюю.
  const taken = Object.values(world.commits).some((commit) => commit.lane === 0 && commit.parents.includes(parent.id))
  const lane = parents.length > 1 ? 0 : taken ? 1 : parent.lane
  return { commits: { ...world.commits, [id]: { id, name, parents, by, column, lane } }, id }
}
const nameOf = (world: World, letter: string) => `${letter}${Object.values(world.commits).filter((commit) => commit.name.startsWith(letter) && !commit.name.endsWith('′')).length + 1}`

const settle = (world: World, who: Who, line: string, out: string[], told: string, change: Partial<World> = {}): World => ({ ...world, last: { who, line, out }, told, ...change })
const move = (world: World, who: Who, copy: Partial<Copy>): World['copies'] => ({ ...world.copies, [who]: { ...world.copies[who], ...copy } })
const full = (world: World, who: Who, line: string) => settle(world, who, line, ['тренажёр: место на картинке кончилось'], 'Больше коммитов сюда не поместится. Нажми «Сначала» и попробуй другой порядок.')

export function commit(world: World, who: Who): World {
  const line = 'git commit'
  if (roomLeft(world) < 1) return full(world, who, line)
  const { commits, id } = grow(world, who, [world.copies[who].main], nameOf(world, who === 'you' ? 'Т' : 'И'))
  const told = who === 'you' ? `Коммит \`${commits[id]!.name}\` есть только на твоём ноутбуке. Ни сервер, ни Илья о нём не знают.` : `Илья записал \`${commits[id]!.name}\` у себя. Ни сервер, ни ты о нём не знаете.`
  return settle(world, who, line, [`[main ${id}] …`], told, { commits, copies: move(world, who, { main: id }) })
}

export function push(world: World, who: Who): World {
  const line = 'git push'
  const { main, origin } = world.copies[who]
  if (main === world.server) return settle(world, who, line, ['Everything up-to-date'], 'Отдавать нечего: на сервере уже всё, что есть в этой ветке. Правка есть, а Git так отвечает — значит, забыт `commit`.')
  if (reach(world.commits, main).has(world.server))
    return settle(world, who, line, [`To ${URL}`, `   ${world.server}..${main}  main -> main`], who === 'you' ? 'Сервер взял: твоя ветка продолжает его историю. Илья увидит это, когда сделает `fetch` или `pull`.' : 'Илья отдал работу на сервер. Твой `origin/main` при этом не сдвинулся: сервер сам никому не звонит.', {
      server: main,
      copies: move(world, who, { origin: main }),
    })
  const seen = origin === world.server
  const behindOnly = reach(world.commits, world.server).has(main)
  const told = behindOnly
    ? `Новых коммитов ${who === 'you' ? 'у тебя' : 'у Ильи'} нет, отдавать нечего, а сервер уже впереди. Нужен \`pull\`.`
    : seen
    ? `Чужой коммит уже скачан, но с ${who === 'you' ? 'твоим' : 'коммитом Ильи'} не соединён. Нужен \`pull\`, тогда \`push\` пройдёт.`
    : `На сервере есть коммит, которого нет ${who === 'you' ? 'у тебя' : 'у Ильи'}. Если бы сервер принял эту ветку, тот коммит пропал бы, поэтому отказ. Сначала \`fetch\` или \`pull\`.`
  return settle(world, who, line, [` ! [rejected]        main -> main (${seen ? 'non-fast-forward' : 'fetch first'})`, `error: failed to push some refs to '${URL}'`], told)
}

export function fetch(world: World, who: Who): World {
  const line = 'git fetch'
  const { origin } = world.copies[who]
  if (origin === world.server) return settle(world, who, line, [], 'Нового на сервере нет. Git в таком случае молчит.')
  return settle(world, who, line, [`From ${URL.replace(/\.git$/, '')}`, `   ${origin}..${world.server}  main       -> origin/main`], `Чужое приехало и лежит под меткой \`origin/main\`. ${who === 'you' ? 'Твоя ветка' : 'Ветка Ильи'} \`main\` и файлы не изменились.`, { copies: move(world, who, { origin: world.server }) })
}

export function pull(world: World, who: Who, joining: Joining): World {
  const line = joining === 'merge' ? 'git pull --no-rebase' : 'git pull --rebase'
  const fetched: World = { ...world, copies: move(world, who, { origin: world.server }) }
  const { main } = world.copies[who]
  const { ahead, behind } = distance(fetched, who)
  // Своё уже лежит поверх серверного: делать нечего, но merge и rebase говорят об этом разными словами.
  if (behind === 0) return settle(fetched, who, line, [ahead > 0 && joining === 'rebase' ? 'Current branch main is up to date.' : 'Already up to date.'], ahead === 0 ? 'Забирать нечего: здесь уже всё, что есть на сервере.' : 'Забирать нечего, зато есть что отдать: `push`.')
  if (ahead === 0) return settle(fetched, who, line, [`Updating ${main}..${world.server}`, 'Fast-forward'], 'Своих неотданных коммитов нет, поэтому метка `main` просто переехала вперёд, на место сервера.', { copies: move(fetched, who, { main: world.server }) })
  if (joining === 'merge') {
    if (roomLeft(world) < 1) return full(world, who, line)
    const { commits, id } = grow(fetched, who, [main, world.server], nameOf(world, 'М'))
    return settle(fetched, who, line, ["Merge made by the 'ort' strategy."], `Вы правили разные места, поэтому Git соединил всё сам: у коммита \`${commits[id]!.name}\` два родителя. Сервер о нём ещё не знает, теперь пройдёт и \`push\`.`, { commits, copies: move(fetched, who, { main: id }) })
  }
  const theirs = reach(world.commits, world.server)
  const own = [...reach(world.commits, main)].map((id) => world.commits[id]!).filter((item) => !theirs.has(item.id) && item.parents.length === 1).sort((a, b) => a.column - b.column)
  if (roomLeft(world) < own.length) return full(world, who, line)
  let next = fetched
  let tip = world.server
  for (const old of own) {
    const { commits, id } = grow(next, who, [tip], `${old.name.replace('′', '')}′`)
    next = { ...next, commits }
    tip = id
  }
  const whose = own.length === 1 ? { you: 'твой коммит', ilya: 'коммит Ильи' }[who] : { you: 'твои коммиты', ilya: 'коммиты Ильи' }[who]
  return settle(next, who, line, ['Successfully rebased and updated refs/heads/main.'], `Git снял ${whose}, встал на место сервера и положил ${own.length === 1 ? 'его' : 'их'} сверху заново: ${own.map((item) => `\`${item.name.replace('′', '')}′\``).join(', ')}. ${own.length === 1 ? 'Номер у него новый' : 'Номера у них новые'}, а история ровная. Теперь пройдёт и \`push\`.`, { copies: move(next, who, { main: tip }) })
}
