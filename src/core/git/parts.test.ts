import { describe, expect, it } from 'vitest'
import { repoFrom, type Past } from './build'
import { graphOf } from './graph'
import { mergeBase, resolve } from './history'
import { ignorer } from './ignore'
import { mergeText, mergeTrees } from './merge'
import { blobId, objectId, treeId } from './objects'
import { countText, fileChanges, hunks, newsText, statText } from './patch'
import { statusOf } from './status'

const lines = (...list: string[]) => list.map((line) => `${line}\n`).join('')
const names = { ours: 'HEAD', theirs: 'sale' }

it('отпечатки те же, что у настоящего git', () => {
  expect(blobId('# Shop\n')).toMatch(/^a00621b/)
  expect(blobId('')).toBe('e69de29bb2d1d6434b8b29ae775ad8c2e48c5391')
  expect(treeId({})).toBe('4b825dc642cb6eb9a060e54bf8d69288fbee4904')
  // Первый коммит живой съёмки целиком: дерево с одним файлом, автор, время и подпись.
  const who = 'Deploy <deploy@shop.example> 1798121968 +0100'
  expect(objectId('commit', `tree ${treeId({ 'README.md': '# Shop\n' })}\nauthor ${who}\ncommitter ${who}\n\nПервый коммит\n`)).toBe('258c31215e137cc1e0a5599caf5e5c3803f6f330')
})

describe('трёхстороннее слияние', () => {
  const base = lines('a', 'b', 'c', 'd', 'e', 'f', 'g')

  it('правки в разных местах складываются, одинаковые берутся один раз', () => {
    expect(mergeText(base, base.replace('a', 'A'), base.replace('g', 'G'), names)).toEqual({ text: lines('A', 'b', 'c', 'd', 'e', 'f', 'G'), clash: false })
    expect(mergeText(base, base.replace('c', 'C'), base.replace('c', 'C'), names)).toEqual({ text: base.replace('c', 'C'), clash: false })
    expect(mergeText(base, base.replace('b\n', ''), base.replace('f\n', 'f\nnew\n'), names)).toEqual({ text: lines('a', 'c', 'd', 'e', 'f', 'new', 'g'), clash: false })
  })

  it('спорит только об одном месте; соседние строки - тоже одно место', () => {
    expect(mergeText(base, base.replace('c', 'X'), base.replace('c', 'Y'), names).text).toBe(lines('a', 'b', '<<<<<<< HEAD', 'X', '=======', 'Y', '>>>>>>> sale', 'd', 'e', 'f', 'g'))
    expect(mergeText(base, base.replace('c', 'X'), base.replace('d', 'Y'), names).clash).toBe(true)
    expect(mergeText(base, base.replace('c', 'X'), base.replace('e', 'Y'), names).clash).toBe(false)
  })

  it('совпавшие строки из спора вынимает, а близкие споры показывает одним', () => {
    expect(mergeText('', lines('one', 'two', 'x'), lines('one', 'two', 'y'), names).text).toBe(lines('one', 'two', '<<<<<<< HEAD', 'x', '=======', 'y', '>>>>>>> sale'))
    const near = mergeText(base, base.replace('b', '1').replace('d', '1'), base.replace('b', '2').replace('d', '2'), names).text
    expect(near.match(/<<<<<<</g)).toHaveLength(1)
    const far = mergeText(base, base.replace('a', '1').replace('g', '1'), base.replace('a', '2').replace('g', '2'), names).text
    expect(far.match(/<<<<<<</g)).toHaveLength(2)
  })

  it('удалённое против изменённого и два новых файла с одним именем - конфликт; правка едет за переименованным', () => {
    const was = { 'a.txt': base, 'b.txt': base }
    const gone = mergeTrees(was, { 'b.txt': base }, { ...was, 'a.txt': base.replace('a', 'A') }, names)
    expect(gone.log).toBe('CONFLICT (modify/delete): a.txt deleted in HEAD and modified in sale.  Version sale of a.txt left in tree.\n')
    expect(gone.clashes['a.txt']).toEqual({ base, ours: null, theirs: base.replace('a', 'A') })
    expect(mergeTrees({}, { n: 'x\n' }, { n: 'y\n' }, names).log).toBe('Auto-merging n\nCONFLICT (add/add): Merge conflict in n\n')
    const moved = mergeTrees(was, { 'dir/a.txt': base, 'b.txt': base }, { ...was, 'a.txt': base.replace('g', 'G') }, names)
    expect([moved.files, moved.clashes]).toEqual([{ 'dir/a.txt': base.replace('g', 'G'), 'b.txt': base }, {}])
  })
})

describe('разница', () => {
  it('новая функция показана целиком, а не вперемешку с соседней', () => {
    const before = 'def one():\n    return 1\n\n\ndef two():\n    return 2\n'
    const after = 'def one():\n    return 1\n\n\ndef new():\n    return 0\n\n\ndef two():\n    return 2\n'
    expect(hunks(before, after)).toBe('@@ -2,5 +2,9 @@ def one():\n     return 1\n \n \n+def new():\n+    return 0\n+\n+\n def two():\n     return 2\n')
  })

  it('файл без перевода строки на конце git помечает', () => {
    expect(hunks('a\nb', 'a\nb\n')).toBe('@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+b\n')
    expect(hunks('', 'a\n')).toBe('@@ -0,0 +1 @@\n+a\n')
  })

  it('столбики, итог и новости: длинное сжато, переименование узнано', () => {
    const many = (count: number, word: string) => Array.from({ length: count }, (_, index) => `${word} ${index}\n`).join('')
    const changes = fileChanges({ 'api/old.py': many(9, 'x'), 'gone.txt': 'a\n' }, { 'api/new.py': many(9, 'x'), 'big.txt': many(200, 'y'), 'empty.txt': '' })
    expect(newsText(changes)).toBe(' rename api/{old.py => new.py} (100%)\n create mode 100644 big.txt\n create mode 100644 empty.txt\n delete mode 100644 gone.txt\n')
    const [move = '', big = '', empty = ''] = statText(changes).split('\n')
    expect([move, empty]).toEqual([' api/{old.py => new.py} |   0', ' empty.txt              |   0'])
    expect(big).toMatch(/^ big\.txt {16}\| 200 \++$/)
    expect(big.length).toBeLessThanOrEqual(80)
    expect(countText(changes)).toBe(' 4 files changed, 200 insertions(+), 1 deletion(-)\n')
    expect(countText(fileChanges({}, { a: '' }))).toBe(' 1 file changed, 0 insertions(+), 0 deletions(-)\n')
  })
})

it('.gitignore: папки, образцы, исключения и привязка к месту', () => {
  const hidden = ignorer({ '.gitignore': '# журналы\n*.log\n!keep.log\n/build\nnode_modules/\ndocs/*.tmp\n**/cache/\n', 'api/.gitignore': 'local.env\n' })
  const paths = ['a.log', 'deep/a.log', 'keep.log', 'build', 'src/build', 'node_modules/x/y.js', 'src/node_modules/x.js', 'docs/a.tmp', 'docs/in/a.tmp', 'src/cache/x', 'api/local.env', 'local.env', 'README.md']
  expect(paths.filter(hidden)).toEqual(['a.log', 'deep/a.log', 'build', 'node_modules/x/y.js', 'src/node_modules/x.js', 'docs/a.tmp', 'src/cache/x', 'api/local.env'])
})

describe('история задания', () => {
  const PAST: Past[] = [
    { message: 'Начало', files: { a: '1\n', b: '1\n' }, tag: 'v1' },
    { branch: 'one', message: 'Первая', files: { a: '2\n' } },
    { branch: 'main', message: 'Своё', files: { c: '1\n' }, author: 'Илья' },
    { branch: 'two', message: 'Вторая', files: { b: null } },
    { branch: 'main', message: 'Влить первую', merge: 'one' },
  ]
  const repo = repoFrom(PAST)

  it('ветки отходят от текущего места, слияние складывает файлы, время не идёт назад', () => {
    const commits = Object.values(repo.commits)
    expect(repo.commits[repo.branches.main!]).toMatchObject({ files: { a: '2\n', b: '1\n', c: '1\n' }, message: 'Влить первую' })
    expect(repo.commits[repo.branches.two!]!.files).toEqual({ a: '1\n', c: '1\n' })
    expect(commits.find(({ message }) => message === 'Своё')!.author).toBe('Илья <ilya@shop.example>')
    for (const { parents, at } of commits) for (const id of parents) expect(repo.commits[id]!.at).toBeLessThan(at)
    expect(repo.head).toEqual({ branch: 'main' })
    expect(statusOf(repo, repo.commits[repo.branches.main!]!.files)).toEqual({ staged: [], unstaged: [], untracked: [], conflicted: [], ignored: [] })
    expect(() => repoFrom([...PAST, { branch: 'x', message: 'x', files: { a: '5\n' } }, { branch: 'main', message: 'y', files: { a: '6\n' } }, { message: 'z', merge: 'x' }])).toThrow('спорит за a')
  })

  it('картинка: main прямо по нулевой дорожке, у веток свои, две ветки не делят одно место', () => {
    const nodes = graphOf(repo)
    const lane = (message: string) => nodes.find((node) => node.message === message)!.lane
    expect(nodes.map(({ column }) => column)).toEqual([0, 1, 2, 3, 4])
    expect(['Начало', 'Своё', 'Влить первую'].map(lane)).toEqual([0, 0, 0])
    expect(lane('Первая')).toBeGreaterThan(0)
    // Линия первой ветки тянется до слияния, поэтому вторая рядом с ней не помещается.
    expect(lane('Вторая')).toBeGreaterThan(lane('Первая'))
    expect(nodes[0]!.labels).toEqual([{ text: 'v1', kind: 'tag' }])
    expect(nodes.at(-1)!.labels).toEqual([{ text: 'main', kind: 'branch', current: true }])
  })

  it('имена коммитов: ветки, метки, шаги назад и общий предок', () => {
    const at = (name: string) => repo.commits[resolve(repo, name) ?? '']?.message ?? null
    expect(['main', 'HEAD~1', 'HEAD^2', 'HEAD^2~1', 'v1', 'refs/heads/two', 'HEAD~9', 'nothing'].map(at)).toEqual(['Влить первую', 'Своё', 'Первая', 'Начало', 'Начало', 'Вторая', null, null])
    expect(at(repo.branches.two!.slice(0, 7))).toBe('Вторая')
    expect(repo.commits[mergeBase(repo.commits, repo.branches.one!, repo.branches.two!)!]!.message).toBe('Начало')
  })
})
