/**
 * Три места, где живёт файл: папка, индекс и последний коммит. Каждое хранит свою версию,
 * git status -s только сравнивает их попарно.
 */
export type FileId = 'app.py' | 'sale.html'
export type Place = 'work' | 'index' | 'head'
/** Номер версии файла; null - здесь его нет. */
export type Copies = Record<Place, number | null>

/** Что написано в файле в каждой его версии. */
export const TEXTS: Record<FileId, readonly string[]> = {
  'app.py': ['price = 340', 'price = 320', 'price = 300', 'price = 280', 'price = 260', 'price = 240'],
  'sale.html': ['−10 %', '−15 %', '−20 %', '−25 %', '−30 %', '−35 %'],
}
export const FILES = Object.keys(TEXTS) as FileId[]
export const textAt = (file: FileId, version: number) => TEXTS[file][version]!

export interface Snapshot {
  id: string
  /** Все файлы проекта целиком, а не только изменённые. */
  files: Partial<Record<FileId, number>>
}
export interface Shop {
  files: Record<FileId, Copies>
  commits: Snapshot[]
  /** Последняя команда и её ответ, как в терминале. */
  line: string | null
  out: string[]
  /** Что произошло, по-русски. */
  told: string
  /** Откуда и куда переехала версия: по этому рисуется движение. from null - файл поправили на месте. */
  moved: { files: FileId[]; from: Place | null; to: Place } | null
}

const IDS = ['258c312', '280cdc7', '6810434', '929f6ca', '137246c', 'd6b145d', '7eb2a2d', 'ee6d581']

export const START: Shop = {
  files: { 'app.py': { work: 1, index: 0, head: 0 }, 'sale.html': { work: 0, index: null, head: null } },
  commits: [{ id: IDS[0]!, files: { 'app.py': 0 } }],
  line: null,
  out: [],
  told: 'Цену в `app.py` поправили, страницу `sale.html` только создали. Обе правки пока живут в одной папке. Положи на полку одну из них.',
  moved: null,
}

/** Две буквы, как в git status -s: слева индекс против истории, справа папка против индекса. */
export function letters({ work, index, head }: Copies): string {
  if (index === null) return work === null ? '  ' : '??'
  return `${head === null ? 'A' : index === head ? ' ' : 'M'}${work === index ? ' ' : 'M'}`
}
/** Ответ git status -s: сначала знакомые файлы, новые в конце. */
export const statusLines = ({ files }: Shop): { file: FileId; xy: string }[] =>
  FILES.map((file) => ({ file, xy: letters(files[file]) }))
    .filter(({ xy }) => xy !== '  ')
    .sort((a, b) => Number(a.xy === '??') - Number(b.xy === '??'))

const put = (shop: Shop, file: FileId, place: Place, version: number | null): Shop['files'] => ({ ...shop.files, [file]: { ...shop.files[file], [place]: version } })
const say = (shop: Shop, line: string | null, told: string, change: Partial<Shop> = {}): Shop => ({ ...shop, line, out: [], moved: null, told, ...change })

export function edit(shop: Shop, file: FileId): Shop {
  const { work, index } = shop.files[file]
  // Тексты идут по кругу, и номер вместе с ними: одинаковый текст - всегда одна и та же версия, иначе status нашёл бы разницу там, где её нет.
  const version = ((work ?? -1) + 1) % TEXTS[file].length
  const told = version === index ? `Теперь \`${file}\` снова такой же, как на полке. Разницы между ними больше нет.` : index !== null && work === index && letters(shop.files[file])[0] !== ' ' ? `\`${file}\` поправили ещё раз, уже после \`git add\`. На полке осталась прежняя версия, поэтому буквы две.` : `Поправили \`${file}\` в папке. Ни индекс, ни история об этом не знают.`
  return say(shop, null, told, { files: put(shop, file, 'work', version), moved: { files: [file], from: null, to: 'work' } })
}

export function add(shop: Shop, file: FileId): Shop {
  const { work, index } = shop.files[file]
  const line = `git add ${file}`
  if (work === index) return say(shop, line, 'Класть нечего: на полке лежит то же самое. Git в таком случае молчит.')
  return say(shop, line, `Версия \`${textAt(file, work!)}\` легла на полку. Из папки она никуда не делась: \`add\` копирует, а не переносит.`, { files: put(shop, file, 'index', work), moved: { files: [file], from: 'work', to: 'index' } })
}

export function commit(shop: Shop): Shop {
  const line = 'git commit -m "…"'
  const staged = FILES.filter((file) => shop.files[file].index !== shop.files[file].head)
  const dirty = FILES.some((file) => shop.files[file].index !== null && shop.files[file].work !== shop.files[file].index)
  const fresh = FILES.some((file) => shop.files[file].index === null && shop.files[file].work !== null)
  if (staged.length === 0) {
    const answer = dirty ? 'no changes added to commit (use "git add" and/or "git commit -a")' : fresh ? 'nothing added to commit but untracked files present (use "git add" to track)' : 'nothing to commit, working tree clean'
    return say(shop, line, dirty || fresh ? 'На полке то же, что в истории, записывать нечего. Правки есть, но только в папке: сначала `git add`.' : 'Записывать нечего: во всех трёх местах одно и то же.', { out: [answer] })
  }
  const files = Object.fromEntries(FILES.map((file) => [file, { ...shop.files[file], head: shop.files[file].index }])) as Shop['files']
  const snapshot: Snapshot = { id: IDS[shop.commits.length % IDS.length]!, files: Object.fromEntries(FILES.flatMap((file) => (files[file].head === null ? [] : [[file, files[file].head]]))) }
  // Файл могли положить на полку и поправить снова: тогда в историю ушла прежняя версия, а новая ждёт в папке.
  const left = FILES.flatMap((file) => (files[file].work === files[file].index ? [] : [files[file].index === null ? `новый файл \`${file}\`` : `новая правка в \`${file}\``]))
  const told = `В историю ушло то, что лежало на полке: ${staged.map((file) => `\`${file}\``).join(' и ')}. ${left.length > 0 ? `В папке ${left.length > 1 ? 'остались' : left[0]!.startsWith('новый') ? 'остался' : 'осталась'} ${left.join(' и ')}.` : 'Теперь во всех трёх местах одно и то же, и `status` молчит.'}`
  return say(shop, line, told, { files, commits: [...shop.commits, snapshot], out: [`[main ${snapshot.id}] …`], moved: { files: staged, from: 'index', to: 'head' } })
}

/** Вернуть файл в папке к тому, что лежит в индексе. */
export function restore(shop: Shop, file: FileId): Shop {
  const { work, index } = shop.files[file]
  const line = `git restore ${file}`
  if (index === null) return say(shop, line, 'Git этого файла ещё не знает, возвращать ему нечего. Сначала файл нужно хоть раз положить на полку.', { out: [`error: pathspec '${file}' did not match any file(s) known to git`] })
  if (work === index) return say(shop, line, 'В папке и так то же, что на полке. Ничего не изменилось.')
  return say(shop, line, `В папку вернулась версия с полки. \`${textAt(file, work!)}\` пропало насовсем: в индексе и в истории этого не было.`, { files: put(shop, file, 'work', index), moved: { files: [file], from: 'index', to: 'work' } })
}

/** Снять файл с полки: в индекс возвращается версия из истории. */
export function restoreStaged(shop: Shop, file: FileId): Shop {
  const { index, head } = shop.files[file]
  const line = `git restore --staged ${file}`
  if (index === null) return say(shop, line, 'На полке этого файла и не было.', { out: [`error: pathspec '${file}' did not match any file(s) known to git`] })
  if (index === head) return say(shop, line, 'На полке и так то же, что в истории. Снимать нечего.')
  return say(shop, line, `Файл сняли с полки, а правка в папке цела. ${head === null ? 'Для Git он снова незнакомый.' : 'В следующий коммит он не попадёт.'}`, { files: put(shop, file, 'index', head), moved: { files: [file], from: 'head', to: 'index' } })
}
