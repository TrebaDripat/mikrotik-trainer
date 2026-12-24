import { describe, expect, it } from 'vitest'
import type { Machine } from '@/core/shell'
import { useGit } from '../bench'
import { after, freeShop, repoOf, SHOP_DIR } from '../story'
import { changesOf, lineDiff, whenText } from './changes'
import { placeScene } from './layout'
import { draftMessage } from './Shelves'
import { disputesIn, pictureOf, suspectsLeft } from './view'

const start = (id: string): Machine => useGit.config.defs.find((def) => def.id === id)!.start()
const dot = (m: Machine, message: string) => pictureOf(m).dots.find((item) => item.commit.message.startsWith(message))
const flagsAt = (m: Machine, message: string) => dot(m, message)?.flags.map((flag) => flag.text) ?? []

describe('история', () => {
  it('до fetch новое видно только в ряду сервера, после него приходит фиолетовой дорожкой', () => {
    const before = start('git-team')
    expect(pictureOf(before).server).toMatchObject({ fresh: 2, unsent: 1 })
    expect(dot(before, 'Картинки полегче')).toBeUndefined()
    const fetched = after(before, 'git fetch')
    expect(pictureOf(fetched).server).toMatchObject({ fresh: 0, unsent: 1 })
    expect(dot(fetched, 'Картинки полегче')).toMatchObject({ paint: 'wan', lost: false })
    expect(dot(fetched, 'Доставка в субботу')).toMatchObject({ paint: 'office', here: true })
    // И после слияния видно, что эти коммиты пришли с сервера.
    expect(dot(after(fetched, 'git pull --no-rebase'), 'Картинки полегче')?.paint).toBe('wan')
  })

  it('одинаковые коммиты стоят друг над другом, и в столбце сервера только один кружок', () => {
    for (const m of [freeShop(), start('git-team'), start('git-tidy')]) {
      const { dots, server } = pictureOf(m)
      for (const above of server!.dots.filter((item) => item.known)) expect(dots.find((item) => item.commit.id === above.commit.id)?.column).toBe(above.column)
      expect(new Set(server!.dots.map((item) => item.column)).size).toBe(server!.dots.length)
    }
  })

  it('лента «ты здесь» и метка ветки едут с новым коммитом, старая ветка остаётся', () => {
    const branched = after(start('git-branch'), 'git switch -c sale')
    expect(flagsAt(branched, 'Сумма заказа')).toEqual(['HEAD', 'sale', 'main'])
    const moved = after(branched, 'echo привет > hello.txt', 'git add hello.txt', 'git commit -m "Шаг"')
    expect(flagsAt(moved, 'Шаг')).toEqual(['HEAD', 'sale'])
    expect(flagsAt(moved, 'Сумма заказа')).toEqual(['main'])
  })

  it('потерянный коммит остаётся на картинке бледным', () => {
    expect(dot(start('git-detached'), 'Округляю сумму')).toMatchObject({ lost: true, paint: 'pale' })
  })

  it('bisect отмечает проверенное и считает, сколько осталось', () => {
    const m = after(start('git-bad-release'), 'git bisect start', 'git bisect bad', 'git bisect good v1.4.1')
    expect(dot(m, 'Скидка от трёх')?.mark).toBe('good')
    expect(dot(m, 'Подпись картинки')?.mark).toBe('bad')
    expect(suspectsLeft(repoOf(m)!)).toBe(9)
    expect(pictureOf(m).busy).toContain('9')
  })

  it('метки одной дорожки не налезают друг на друга и не вылезают за край', () => {
    const states = [freeShop(), after(freeShop(), 'git fetch'), ...useGit.config.defs.map((def) => def.start())]
    for (const m of states)
      for (const width of [230, 780, 860]) {
        const scene = placeScene(pictureOf(m), width)
        for (const flag of scene.flags) {
          expect(flag.x, flag.text).toBeGreaterThanOrEqual(0)
          expect(flag.x + flag.width, flag.text).toBeLessThanOrEqual(scene.width)
          const near = scene.flags.filter((other) => other !== flag && other.y === flag.y && other.x < flag.x + flag.width && flag.x < other.x + other.width)
          expect(near.map((other) => `${flag.text} и ${other.text}`)).toEqual([])
        }
      }
  })
})

describe('полки', () => {
  const shelves = (m: Machine) => {
    const { folder, index, saved } = pictureOf(m).shelves
    return { folder: folder.map((file) => file.path), index: index.map((file) => file.path), saved }
  }
  it('файл переезжает от add, commit и restore', () => {
    const edited = after(start('git-branch'), 'echo привет > hello.txt')
    expect(shelves(edited)).toMatchObject({ folder: ['hello.txt'], index: [] })
    const added = after(edited, 'git add hello.txt')
    expect(shelves(added)).toMatchObject({ folder: [], index: ['hello.txt'] })
    expect(shelves(after(added, 'git restore --staged hello.txt'))).toMatchObject({ folder: ['hello.txt'], index: [] })
    const saved = shelves(after(added, 'git commit -m "Привет"'))
    expect(saved).toMatchObject({ folder: [], index: [] })
    expect(saved.saved).toContain('hello.txt')
  })

  it('до git init вся папка на первой полке, истории нет', () => {
    const picture = pictureOf(start('git-first'))
    expect(picture.repo).toBeNull()
    expect(picture.shelves.folder.map((file) => file.path)).toEqual(['README.md', 'prices.yml'])
  })

  it('при конфликте видны обе стороны', () => {
    const { shelves: view, busy } = pictureOf(after(start('git-clash'), 'git merge sale'))
    expect(view.conflicted).toEqual(['prices.yml'])
    expect(view.disputes).toEqual([{ path: 'prices.yml', ours: ['Кружка «Сервер»: 360'], theirs: ['Кружка «Сервер»: 299'], from: 'sale' }])
    expect(busy).toBe('слияние ждёт тебя')
  })

  it('несколько спорных мест читаются по отдельности', () => {
    expect(disputesIn('a', 'x\n<<<<<<< HEAD\n1\n=======\n2\n>>>>>>> b\ny\n<<<<<<< HEAD\n=======\n3\n>>>>>>> b\n')).toEqual([
      { path: 'a', ours: ['1'], theirs: ['2'], from: 'b' },
      { path: 'a', ours: [], theirs: ['3'], from: 'b' },
    ])
  })

  it('подпись для кнопки коммита говорит, что поменялось', () => {
    expect(draftMessage([{ path: 'a.txt', kind: 'new' }])).toBe('Новый файл a.txt')
    expect(draftMessage([{ path: 'a.txt', kind: 'modified' }, { path: 'b.txt', kind: 'new' }])).toBe('Правки: a.txt, b.txt')
  })
})

describe('карточка коммита', () => {
  it('показывает минусы и плюсы рядом с соседними строками', () => {
    expect(lineDiff('a\nb\nc\n', 'a\nB\nc\n').map(({ sign, text }) => sign + text)).toEqual([' a', '-b', '+B', ' c'])
    const m = start('git-clash')
    const repo = repoOf(m)!
    const [change] = changesOf(repo, repo.commits[repo.branches.main!]!)
    expect(change).toMatchObject({ path: 'prices.yml', kind: 'modified' })
    expect(change!.lines.map(({ sign }) => sign)).toEqual(['-', '+', ' '])
  })

  it('время говорит по-человечески', () => {
    const now = Date.UTC(2027, 2, 16, 10, 15)
    expect([whenText(now - 3_600_000, now), whenText(now - 20 * 3_600_000, now), whenText(now - 122 * 3_600_000, now)]).toEqual(['сегодня в 09:15', 'вчера в 14:15', '11 марта в 08:15'])
  })
})

it('папка проекта одна и та же у всех заданий', () => {
  for (const def of useGit.config.defs) expect(def.start().cwd, def.id).toBe(SHOP_DIR)
})
