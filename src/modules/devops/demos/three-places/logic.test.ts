import { describe, expect, it } from 'vitest'
import { add, commit, edit, letters, restore, restoreStaged, START, statusLines, textAt } from './logic'

const status = (shop: typeof START) => statusLines(shop).map(({ file, xy }) => `${xy} ${file}`)

describe('папка, индекс и история', () => {
  it('git status -s: слева индекс против истории, справа папка против индекса', () => {
    expect(status(START)).toEqual([' M app.py', '?? sale.html'])
    expect(status(add(START, 'app.py'))).toEqual(['M  app.py', '?? sale.html'])
    expect(status(edit(add(START, 'app.py'), 'app.py'))).toEqual(['MM app.py', '?? sale.html'])
    expect(status(edit(add(START, 'sale.html'), 'sale.html'))).toEqual([' M app.py', 'AM sale.html'])
    expect(letters({ work: 2, index: 2, head: 2 })).toBe('  ')
  })

  it('коммит берёт версию с полки, а не из папки', () => {
    const shop = commit(edit(add(START, 'app.py'), 'app.py'))
    expect(shop.files['app.py']).toEqual({ work: 2, index: 1, head: 1 })
    expect(status(shop)).toEqual([' M app.py', '?? sale.html'])
  })

  it('каждый коммит — снимок всего проекта, даже если меняли один файл', () => {
    const shop = commit(add(commit(add(START, 'app.py')), 'sale.html'))
    expect(shop.commits.map(({ files }) => files)).toEqual([{ 'app.py': 0 }, { 'app.py': 1 }, { 'app.py': 1, 'sale.html': 0 }])
  })

  it('правка, вернувшая прежний текст, правкой не считается', () => {
    let shop = START
    for (let turn = 0; turn < 5; turn++) shop = edit(shop, 'app.py')
    expect(textAt('app.py', shop.files['app.py'].work!)).toBe(textAt('app.py', shop.files['app.py'].head!))
    expect(status(shop)).toEqual(['?? sale.html'])
  })

  it('без git add коммита нет', () => {
    const shop = commit(START)
    expect(shop.commits).toHaveLength(1)
    expect(shop.out[0]).toBe('no changes added to commit (use "git add" and/or "git commit -a")')
  })

  it('restore возвращает файл с полки, --staged снимает с неё, не трогая папку', () => {
    const staged = add(START, 'app.py')
    expect(restore(edit(staged, 'app.py'), 'app.py').files['app.py']).toEqual({ work: 1, index: 1, head: 0 })
    expect(restoreStaged(staged, 'app.py').files['app.py']).toEqual({ work: 1, index: 0, head: 0 })
    expect(status(restoreStaged(add(START, 'sale.html'), 'sale.html'))).toContain('?? sale.html')
    expect(restore(START, 'sale.html').out[0]).toContain('did not match any file(s) known to git')
  })
})
