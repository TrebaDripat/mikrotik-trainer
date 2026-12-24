import { focusWindow, moveWindow } from '../engine/actions'
import type { WbWindow } from '@/store/winbox'
import { aimAt } from './aim'
import { intersect, minus, overlaps, union, type Box, type Side } from './place'
import type { QuestNow } from './quest-now'

/** Всё, что нужно нарисовать поверх макета. Координаты - от левого верхнего угла слоя подсветки. */
export interface Scene {
  address: string
  say: string
  value?: string
  /** Вырез в затемнении: сюда смотреть. null - показать не на что. */
  hole: Box | null
  /** Что обвести рамкой. Обычно то же самое, но при перетаскивании вырез шире: до места, куда несут строку. */
  ring: Box | null
  /** Рядом с чем висит бирка. */
  anchor: Box
  /** Чего бирка не должна закрывать, кроме самой цели. */
  avoid: Box[]
  order: Side[]
  bounds: { w: number; h: number }
  /** Где слой стоит в окне браузера. */
  origin: { x: number; y: number }
  /** Перетаскивание: линия, на которую надо отпустить строку. */
  dropLine: Box | null
  /** Цель есть, но её не видно: окно закрыто другим или уехало за край, строка прокручена. */
  trouble: boolean
}

const findTarget = (root: ParentNode, address: string): HTMLElement | null => root.querySelector<HTMLElement>(`[data-wb="${address.replace(/["\\]/g, '\\$&')}"]`)

function boxOf(element: Element, origin: { x: number; y: number }): Box {
  const r = element.getBoundingClientRect()
  return { x: r.left - origin.x, y: r.top - origin.y, w: r.width, h: r.height }
}

/** Что обвести: поле вместе с его стрелкой, галочку вместе с подписью, строку вместе с комментарием над ней. */
function framed(element: HTMLElement): HTMLElement {
  const whole = element.matches('input[type=checkbox]')
    ? element.closest('label')
    : /\/(field|item):[^/]*$/.test(element.dataset.wb ?? '')
      ? element.closest<HTMLElement>('[data-control]')
      : element.closest<HTMLElement>('tbody[data-record]')
  return whole ?? element
}

/** Видимая часть элемента: всё, что срезано прокруткой или краем окна, отбрасываем. */
function visibleBox(element: HTMLElement, root: HTMLElement, origin: Scene['origin']): Box | null {
  const full = boxOf(element, origin)
  let box: Box | null = full
  for (let parent = element.parentElement; box && parent; parent = parent.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(parent)
    if (parent === root || ![overflowX, overflowY].every((value) => value === 'visible' || value === '')) box = intersect(box, boxOf(parent, origin))
    if (parent === root) break
  }
  // Краешек в пару пикселей - это ещё не «видно».
  return box && box.h >= Math.min(full.h, 12) - 1 && box.w >= Math.min(full.w, 12) - 1 ? box : null
}

const scrollerOf = (element: HTMLElement, root: HTMLElement): HTMLElement | null => {
  for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
    if (parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent
  }
  return null
}

const hostOf = (element: HTMLElement): HTMLElement | null => element.closest<HTMLElement>('[data-wb-window]')

/** Окна выше того, где лежит цель. */
function coversOf(host: HTMLElement, root: HTMLElement, windows: WbWindow[], origin: Scene['origin']): Box[] {
  const z = windows.find((w) => w.key === host.dataset.wbWindow)?.z ?? Infinity
  return windows
    .filter((w) => w.z > z)
    .flatMap((w) => {
      const element = root.querySelector(`[data-wb-window="${w.key}"]`)
      return element ? [boxOf(element, origin)] : []
    })
}

/** Самый большой кусок окна, который ещё виден: щёлкни по нему, и окно поднимется. */
function visiblePiece(host: Box, covers: Box[], bounds: Scene['bounds']): Box | null {
  const whole = intersect(host, { x: 0, y: 0, ...bounds })
  const pieces = covers.reduce((rest, cover) => rest.flatMap((piece) => minus(piece, cover)), whole ? [whole] : [])
  const best = pieces.toSorted((a, b) => b.w * b.h - a.w * a.h)[0]
  return best && best.w >= 24 && best.h >= 14 ? best : null
}

/** Кнопки, вкладки и строки окна подписываем снизу, чтобы не закрыть соседей; пункты меню и поля - справа. */
const sidesFor = (address: string): Side[] =>
  (address.startsWith('win:') && !address.includes('/add:')) || address.includes('/tab:') ? ['below', 'above', 'right', 'left'] : ['right', 'below', 'above', 'left']

/** Измеряет макет. null - показывать нечего: элемента нет на экране. */
export function readScene(root: HTMLElement, layer: HTMLElement, now: QuestNow): Scene | null {
  const aim = aimAt(now.move, now.snapshot, (address) => findTarget(root, address) !== null)
  const element = findTarget(root, aim.address)
  const { left, top, width, height } = layer.getBoundingClientRect()
  // Нулевой размер - макет спрятан: мерить нечего и двигать окна не за что.
  if (!element || width === 0) return null
  const origin = { x: left, y: top }
  const bounds = { w: width, h: height }
  const scene: Omit<Scene, 'hole' | 'ring' | 'anchor'> = { address: aim.address, say: aim.say, value: aim.value, bounds, origin, avoid: [], dropLine: null, order: sidesFor(aim.address), trouble: false }

  const box = visibleBox(framed(element), root, origin)
  const list = box ? null : scrollerOf(element, root)
  // Строка уехала из списка: показать можно только на сам список.
  const seen = box ?? (list && visibleBox(list, root, origin))
  const host = hostOf(element)
  const covers = host ? coversOf(host, root, now.snapshot.windows, origin) : []
  const middle = seen && { x: seen.x + seen.w / 2 - 1, y: seen.y + seen.h / 2 - 1, w: 2, h: 2 }

  if (!middle || covers.some((cover) => overlaps(cover, middle))) {
    const piece = host && visiblePiece(boxOf(host, origin), covers, bounds)
    const anchor = piece ?? { x: 0, y: 0, w: 0, h: 0 }
    return { ...scene, say: seen ? 'Вернись в это окно' : 'Подвинь это окно обратно', value: undefined, hole: piece, ring: piece, anchor, order: ['above', 'right', 'left', 'below'], trouble: true }
  }
  if (!box) {
    const below = list !== null && element.getBoundingClientRect().top > list.getBoundingClientRect().top
    const edge = { ...seen, y: below ? seen.y + seen.h - 4 : seen.y, h: 4 }
    return { ...scene, say: below ? 'Прокрути вниз' : 'Прокрути вверх', value: undefined, hole: seen, ring: seen, anchor: edge, order: [below ? 'above' : 'below'], trouble: true }
  }

  // Окно сообщения надо прочитать, поэтому светлым остаётся всё оно, а не одна его кнопка.
  const message = element.closest('[role=alertdialog]')
  if (message) return { ...scene, hole: boxOf(message, origin), ring: box, anchor: box }
  if (aim.above === undefined) return { ...scene, hole: box, ring: box, anchor: box }
  const before = findTarget(root, aim.above)
  const row = before && visibleBox(framed(before), root, origin)
  if (!row) return { ...scene, say: 'Перетащи эту строку выше', hole: box, ring: box, anchor: box }
  return { ...scene, hole: union(box, row), ring: box, anchor: row, avoid: [box], order: ['above', 'below', 'right', 'left'], dropLine: { x: row.x, y: row.y - 2, w: row.w, h: 4 } }
}

/** Показывает спрятанную цель: поднимает её окно, прокручивает список, возвращает окно из-за края. */
export function bringIntoView(root: HTMLElement, address: string, windows: WbWindow[]) {
  const element = findTarget(root, address)
  if (!element) return
  const host = hostOf(element)
  const w = windows.find((item) => item.key === host?.dataset.wbWindow)
  if (w) focusWindow(w.key)
  const hidden = () => visibleBox(framed(element), root, { x: 0, y: 0 }) === null
  const list = scrollerOf(element, root)
  if (list && hidden()) {
    // Не scrollIntoView: он сдвинул бы заодно страницу вокруг макета, а строку мог бы оставить под шапкой таблицы.
    const row = element.getBoundingClientRect()
    const view = list.getBoundingClientRect()
    list.scrollTop += row.top + row.height / 2 - (view.top + view.height / 2)
  }
  const desk = host?.parentElement?.getBoundingClientRect()
  if (!w || !host || !desk || !hidden()) return
  const frame = host.getBoundingClientRect()
  const outside = { x: Math.max(0, frame.right - desk.right), y: Math.max(0, frame.bottom - desk.bottom) }
  if (outside.x > 0 || outside.y > 0) moveWindow(w.key, Math.max(0, w.x - outside.x), Math.max(0, w.y - outside.y))
}

/** Сцена не поменялась: перерисовывать нечего. */
export const sameScene = (a: Scene | null, b: Scene | null): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)
