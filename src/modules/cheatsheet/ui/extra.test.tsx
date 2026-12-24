import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { TERMS, termById } from '@/shared/glossary'
import { isLessonId } from '@/shared/lessons'
import { parseCidr, subnetOf } from '@/shared/net/ip'
import CheatsheetModule from '..'
import { CHECKLISTS } from '../data/checklists'
import { TABLES } from '../data/tables'
import { patchCheatsheet, useCheatsheet, type Section } from '../store'

const open = (section: Section) => {
  act(() => patchCheatsheet({ section }))
  render(<CheatsheetModule />)
}
beforeEach(() => useCheatsheet.setState(useCheatsheet.getInitialState(), true))

describe('словарь', () => {
  it('слова не повторяются, и каждое ведёт в свой урок', () => {
    expect(new Set(TERMS.map((term) => term.id)).size).toBe(TERMS.length)
    expect(new Set(TERMS.map((term) => term.word)).size).toBe(TERMS.length)
    expect(TERMS.filter((term) => !term.lesson || !isLessonId(term.lesson)).map((term) => term.id)).toEqual([])
    expect(TERMS.filter((term) => / - |"|!/.test(term.text)).map((term) => term.id)).toEqual([])
    expect(termById('vlan')?.word).toBe('VLAN')
  })

  it('ищет по слову, по второму имени и без буквы ё', async () => {
    const user = userEvent.setup()
    open('glossary')
    await user.type(screen.getByRole('searchbox', { name: 'Найти слово' }), 'коммутатор')
    expect(screen.getAllByRole('term')[0]).toHaveTextContent('Свитч')
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'чужои')
    expect(screen.getByText(/Такого слова нет/)).toBeInTheDocument()
  })
})

describe('таблицы', () => {
  it('у каждой строки столько ячеек, сколько колонок', () => {
    for (const table of TABLES) for (const row of table.rows) expect(row, `${table.id}: ${row[0]}`).toHaveLength(table.head.length)
  })

  it('маски сходятся с арифметикой', () => {
    const { rows } = TABLES.find((table) => table.id === 'masks')!
    for (const [prefix = '', , size = '', usable = ''] of rows) {
      const net = subnetOf(parseCidr(`10.0.0.0${prefix}`)!.ip, Number(prefix.slice(1)))
      expect([Number(size.replace(/\s/g, '')), Number(usable.replace(/\s/g, ''))], prefix).toEqual([net.size, net.usable])
    }
  })
})

describe('чек-листы', () => {
  it('отметки живут при переходе между списками и снимаются кнопкой', async () => {
    const user = userEvent.setup()
    open('checklists')
    await user.click(screen.getAllByRole('checkbox')[0]!)
    expect(screen.getByRole('status')).toHaveTextContent(`Сделано: 1 из ${CHECKLISTS[0]!.items.length}`)
    const picker = screen.getByRole('group', { name: 'Чек-лист' })
    await user.click(within(picker).getByRole('radio', { name: CHECKLISTS[1]!.title }))
    expect(screen.getByRole('status')).toHaveTextContent('Сделано: 0')
    await user.click(within(picker).getByRole('radio', { name: CHECKLISTS[0]!.title }))
    await user.click(screen.getByRole('button', { name: 'Снять отметки' }))
    expect(screen.getAllByRole('checkbox')[0]).not.toBeChecked()
  })
})
