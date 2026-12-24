import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useApp } from '@/store'
import { clickTarget, currentSnapshot, focusWindow, moveWindow, openWindow, startQuest } from '../engine/actions'
import { runMove } from '../engine/driver'
import { showMove } from './demo'
import { questNow } from './quest-now'
import { Spotlight } from './Spotlight'
import { useCoach } from './state'

const app = () => useApp.getState()

/** Макет из прямоугольников: jsdom ничего не измеряет, поэтому размеры лежат в data-rect. */
interface Piece {
  wb?: string
  win?: string
  rect: [x: number, y: number, w: number, h: number]
  /** Высота содержимого: больше своей - значит, список прокручивается. */
  scroll?: number
  inside?: Piece[]
}

const Mock = ({ wb, win, rect, scroll, inside }: Piece) => (
  <div data-wb={wb} data-wb-window={win} data-rect={rect.join()} data-scroll={scroll} style={scroll ? { overflowY: 'auto' } : undefined}>
    {inside?.map((piece, index) => <Mock key={index} {...piece} />)}
  </div>
)

const scene = (...pieces: Piece[]) => (
  <div data-wb-root data-rect="0,0,900,560">
    {pieces.map((piece, index) => (
      <Mock key={index} {...piece} />
    ))}
    <Spotlight />
  </div>
)

const frame = () => document.querySelector<HTMLElement>('[data-coach=frame]')
const tag = () => document.querySelector('[data-coach=tag]')?.textContent ?? null
/** Адрес, на который показывает рамка, и слова на бирке. */
const shown = () => ({ at: frame()?.dataset.target ?? null, tag: tag() })
const topWindow = () => [...app().windows].sort((a, b) => b.z - a.z)[0]?.key

const MENU: Piece = { wb: 'menu:ip', rect: [0, 200, 138, 20] }
const FIREWALL: Piece = { win: 'window:firewall', rect: [160, 40, 600, 330], inside: [{ wb: 'win:firewall/nat/btn:add', rect: [164, 90, 24, 22] }] }

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
  useCoach.setState(useCoach.getInitialState(), true)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const own = this instanceof HTMLElement ? (this.dataset.rect ?? this.closest<HTMLElement>('[data-wb-root]')?.dataset.rect) : undefined
    const [x = 0, y = 0, width = 0, height = 0] = (own ?? '').split(',').map(Number)
    return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) }
  })
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
    return Number(this.getAttribute('data-scroll') ?? 0)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('подсветка', () => {
  it('без квеста ничего не рисует, с квестом ведёт от меню к полю и дальше к варианту в списке', () => {
    const { rerender } = render(scene(MENU))
    expect(shown()).toEqual({ at: null, tag: null })

    act(() => startQuest('nat', 'v6'))
    expect(shown()).toEqual({ at: 'menu:ip', tag: 'Нажми сюда' })

    act(() => {
      for (const target of ['menu:ip', 'menu:ip.firewall', 'win:firewall/nat/btn:add']) clickTarget(target)
    })
    // Нужного поля на экране нет: не показываем ничего, а не пустую рамку в углу.
    expect(shown()).toEqual({ at: null, tag: null })

    const chain: Piece = { wb: 'dlg:nat-rule/field:chain', rect: [260, 120, 180, 20] }
    rerender(scene({ win: 'dialog:nat-rule', rect: [200, 80, 420, 400], inside: [chain] }))
    act(() => vi.advanceTimersByTime(20))
    expect(shown()).toEqual({ at: 'dlg:nat-rule/field:chain', tag: 'Выбери srcnat' })

    rerender(scene({ win: 'dialog:nat-rule', rect: [200, 80, 420, 400], inside: [chain] }, { wb: 'dlg:nat-rule/field:chain/opt:srcnat', rect: [260, 160, 180, 19] }))
    act(() => vi.advanceTimersByTime(20))
    expect(shown()).toEqual({ at: 'dlg:nat-rule/field:chain/opt:srcnat', tag: 'Выбери srcnat' })
  })

  it('не перехватывает щелчки и идёт за окном, пока его тащат', () => {
    const { rerender } = render(scene(MENU))
    act(() => startQuest('nat', 'v6'))
    expect(frame()?.parentElement?.className).toContain('pointer-events-none')
    const before = frame()?.style.transform
    rerender(scene({ ...MENU, rect: [0, 260, 138, 20] }))
    act(() => vi.advanceTimersByTime(20))
    expect(frame()?.style.transform).not.toBe(before)
  })

  it('открытое сообщение WinBox закрывают первым', () => {
    render(scene(MENU, { wb: 'msg/ok', rect: [400, 300, 80, 22] }))
    act(() => startQuest('nat', 'v6'))
    act(() => app().setMessage({ kind: 'info', text: 'Пояснение' }))
    expect(shown().at).toBe('msg/ok')
  })

  it('поднимает окно с новой целью, а если ученик закрыл его сам, зовёт обратно и возвращает не сразу', () => {
    act(() => startQuest('nat', 'v6'))
    act(() => {
      openWindow('firewall', 'nat')
      // Второго окна в этом тесте достаточно любого: важно только, что оно выше и закрывает кнопку.
      app().setWindows((windows) => [...windows, { ...windows[0]!, key: 'window:other', z: 5 }])
    })
    render(scene(MENU, FIREWALL, { win: 'window:other', rect: [160, 62, 600, 330] }))
    expect(topWindow()).toBe('window:firewall')
    expect(shown()).toEqual({ at: 'win:firewall/nat/btn:add', tag: 'Нажми сюда' })

    act(() => focusWindow('window:other'))
    act(() => vi.advanceTimersByTime(100))
    expect(topWindow()).toBe('window:other')
    expect(tag()).toBe('Вернись в это окно')

    act(() => vi.advanceTimersByTime(3200))
    expect(topWindow()).toBe('window:firewall')

    // Второй раз не спорим: ученик явно хочет посмотреть другое окно.
    act(() => focusWindow('window:other'))
    act(() => vi.advanceTimersByTime(5000))
    expect(topWindow()).toBe('window:other')
  })
})

describe('окно и списки', () => {
  it('возвращает окно, если нужная кнопка уехала за край рабочей области', () => {
    act(() => startQuest('nat', 'v6'))
    act(() => {
      openWindow('firewall', 'nat')
      moveWindow('window:firewall', 700, 40)
    })
    const far: Piece = { win: 'window:firewall', rect: [860, 40, 600, 330], inside: [{ wb: 'win:firewall/nat/btn:add', rect: [920, 90, 24, 22] }] }
    render(scene({ rect: [160, 0, 740, 560], inside: [far] }))
    expect(app().windows[0]?.x).toBe(140)
  })

  const row = (id: number, y: number): Piece => ({ wb: `win:firewall/filter/row:filter:${id}`, rect: [170, y, 580, 20] })
  /** Проходит квест до первого движения такого вида. */
  const walkTo = (kind: string) => {
    for (let i = 0; i < 80; i++) {
      const now = questNow(app())
      if (!now || now.move.action.do === kind) return
      act(() => runMove(now.move, now.progress.step))
    }
  }

  it('перетаскивание: рамка на самой строке, а бирка у той, выше которой надо встать', () => {
    act(() => startQuest('forward', 'v6'))
    walkTo('drag')
    render(scene({ win: 'window:firewall', rect: [160, 40, 600, 330], inside: [row(7, 260), row(8, 280)] }))
    expect(shown()).toEqual({ at: 'win:firewall/filter/row:filter:8', tag: 'Перетащи выше этой строки' })
    expect(frame()?.style.transform).toContain('279px')
  })

  it('строка уехала из списка: прокручивает к ней и подсказывает, куда крутить', () => {
    act(() => startQuest('forward', 'v6'))
    walkTo('drag')
    const list: Piece = { rect: [165, 100, 590, 160], scroll: 400, inside: [row(7, 420), row(8, 440)] }
    const { container } = render(scene({ win: 'window:firewall', rect: [160, 40, 600, 330], inside: [list] }))
    expect(container.querySelector('[data-scroll="400"]')?.scrollTop).toBe(270)
    expect(tag()).toBe('Прокрути вниз')
  })
})

describe('кнопка «Показать»', () => {
  it('ведёт курсор к цели и делает ровно одно движение', async () => {
    render(scene(MENU))
    act(() => startQuest('nat', 'v6'))
    act(() => void showMove(null, false))
    expect(document.querySelector('[data-coach=cursor]')).not.toBeNull()
    expect(app().openMenu).toBeNull()

    await act(() => vi.advanceTimersByTimeAsync(3000))
    expect(app().openMenu).toBe('ip')
    expect(app().windows).toHaveLength(0)
    expect(document.querySelector('[data-coach=cursor]')).toBeNull()
  })

  it('не вмешивается, если ученик успел сделать это сам', async () => {
    render(scene(MENU))
    act(() => startQuest('nat', 'v6'))
    act(() => void showMove(null, false))
    act(() => clickTarget('menu:ip'))
    await act(() => vi.advanceTimersByTimeAsync(3000))
    expect(currentSnapshot().openMenu).toBe('ip')
    expect(app().windows).toHaveLength(0)
  })
})
