import { createElement } from 'react'
import { act, render } from '@testing-library/react'
import userEvent, { PointerEventsCheckLevel, type UserEvent } from '@testing-library/user-event'
import type { RosVersion } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import { useApp } from '@/store'
import { confirmStep, currentSnapshot, startQuest } from '../engine/actions'
import { fingerprint, LIMIT, nextMove, type Move } from '../engine/driver'
import { questDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'
import type { QuestStep } from '../engine/types'
import WinboxModule from '../index'

/** Только для тестов: проходит квест руками ученика, настоящими событиями DOM. В приложение не попадает. */

/** Элемент макета по адресу цели. */
export const find = (address: string) => document.querySelector<HTMLElement>(`[data-wb="${address.replace(/["\\]/g, '\\$&')}"]`)

/** То же, но без элемента идти дальше нельзя. */
export function need(address: string): HTMLElement {
  const element = find(address)
  if (!element) throw new Error(`на экране нет элемента ${address}`)
  return element
}

/** delay: null - печатаем без пауз; проверку pointer-events пропускаем: стилей в тестах нет, а стоит она дорого. */
export const learner = () => userEvent.setup({ delay: null, pointerEventsCheck: PointerEventsCheckLevel.Never })

async function typeInto(user: UserEvent, input: HTMLElement, text: string) {
  await user.click(input)
  await user.clear(input)
  // В user-event фигурные и квадратные скобки - команды, удвоенная скобка печатается как есть.
  if (text) await user.type(input, text.replace(/[{[]/g, '$&$&'))
}

/** Раскрыть список, если он закрыт, и выбрать вариант. */
async function pick(user: UserEvent, address: string, value: string) {
  const option = `${address}/opt:${value}`
  if (!find(option)) await user.click(need(address))
  await user.click(need(option))
}

/** Поле со стрелками: строка на каждое значение, лишние строки убираем. */
async function fillList(user: UserEvent, address: string, values: string[]) {
  for (const [n, value] of values.entries()) {
    const item = `${address}/item:${n}`
    if (!find(item)) await user.click(need(`${address}/more`))
    if (need(item) instanceof HTMLInputElement) await typeInto(user, need(item), value)
    else await pick(user, item, value)
  }
  while (find(`${address}/item:${values.length}`)) await user.click(need(`${address}/less:${values.length}`))
}

async function perform(user: UserEvent, { target, action }: Move, step: QuestStep) {
  if (action.do === 'look') {
    const confirm = find('coach/confirm')
    return confirm ? user.click(confirm) : act(() => confirmStep(step.id))
  }
  if (action.do === 'click') return user.click(need(target))
  if (action.do === 'dblclick') return user.dblClick(need(target))
  if (action.do === 'type') return typeInto(user, need(target), action.value)
  if (action.do === 'select') return pick(user, target, action.value)
  if (action.do === 'multi') return fillList(user, target, action.values)
  if (action.do === 'drag') {
    const before = need(`${target.slice(0, target.lastIndexOf('/row:'))}/row:${action.before}`)
    return user.pointer([{ keys: '[MouseLeft>]', target: need(target) }, { target: before }, { keys: '[/MouseLeft]', target: before }])
  }
  const box = need(action.option === undefined ? target : `${target}/opt:${action.option}`)
  if (!(box instanceof HTMLInputElement) || box.checked === action.value) throw new Error(`галочка ${box.dataset.wb} уже ${action.value ? 'стоит' : 'снята'} или это не галочка`)
  return user.click(box)
}

/**
 * Рисует раздел и проходит квест от начала до конца. Движок (nextMove) подсказывает только, что делать, а делает
 * это пользователь: щёлкает, печатает, раскрывает списки, тащит строки. Возвращает заголовки шагов по порядку.
 * Квест застрял - бросает ошибку с этапом, шагом и адресом элемента.
 */
export async function walkQuest(id: QuestId, version: RosVersion): Promise<string[]> {
  const user = learner()
  const quest = questDef(id, version)
  const log: string[] = []
  startQuest(id, version)
  const view = render(createElement(WinboxModule))
  try {
    for (let i = 0; i < LIMIT; i++) {
      if (!useApp.getState().activeQuest) return log
      const s = currentSnapshot()
      const { step, stage } = questProgress(quest, s)
      const move = nextMove(step, s)
      const where = `${id}:${version}, этап «${stage.title}», шаг «${step.title}» (${move.target}, ${JSON.stringify(move.action)})`
      try {
        await perform(user, move, step)
      } catch (cause) {
        throw new Error(`${where}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
      }
      const { message, nudge, activeQuest } = useApp.getState()
      if (message) throw new Error(`${where}: появилось сообщение «${message.text}»`)
      if (activeQuest && fingerprint(currentSnapshot()) === fingerprint(s)) throw new Error(`${where}: ничего не изменилось${nudge ? ` (${nudge.text})` : ''}`)
      if (log.at(-1) !== step.title) log.push(step.title)
    }
    throw new Error(`${id}:${version}: квест не закончился за ${LIMIT} движений`)
  } finally {
    view.unmount()
  }
}
