import { beforeEach, describe, expect, it } from 'vitest'
import { updateItem } from '@/core/router/edit'
import { stateAfter } from '@/core/router/presets'
import { parseSpeed, speedText } from '@/core/router/speed'
import type { RosVersion, SimpleQueue } from '@/core/router/types'
import { useApp } from '@/store'
import { clickTarget, currentSnapshot, openRow, openWindow, setField, startQuest } from '../engine/actions'
import { finishQuest, playQuest } from '../engine/driver'
import { questDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

const app = () => useApp.getState()
const versions: RosVersion[] = ['v6', 'v7']

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

it.each(versions)('квест «Скорость для гостей» проходится в %s', (version) => {
  const log = playQuest('queue', version)
  expect(app().config).toEqual(stateAfter('queue', version))
  expect(log[0]).toBe('Создай очередь')
  expect(log.at(-1)).toBe('Проверь, нет ли здесь FastTrack')
})

it.each<[string, Partial<SimpleQueue>, RegExp]>([
  ['очередь на свою сеть', { target: '192.168.88.0/24' }, /придержишь не гостей, а офис/],
  ['очередь на мост', { target: 'bridge:1' }, /bridge-lan, а это своя сеть/],
  ['очередь на провайдера', { target: 'ether1' }, /ether1-wan: под ограничение попадут все/],
  ['один адрес', { target: '192.168.20.254' }, /один адрес/],
  ['чужая сеть', { target: '192.168.30.0/24' }, /Очередь их не увидит/],
  ['забыта буква M', { downloadLimit: '10' }, /10 бит\/с/],
  ['закрыта одна сторона', { uploadLimit: '' }, /Target Upload осталось unlimited/],
  ['очередь выключена', { disabled: true }, /выключена/],
])('%s: тренер объясняет, «Показать» исправляет', (_name, patch, text) => {
  for (const version of versions) {
    startQuest('queue', version)
    const good = stateAfter('queue', version)
    app().loadConfig(updateItem(good, 'queues', 'queue:1', patch))
    const { mistake, step } = questProgress(questDef('queue', version), currentSnapshot())
    expect(mistake).toMatch(text)
    expect(mistake).not.toMatch(/ - |"|!(?!»)|undefined|null|unknown/)
    expect(step.instead?.(currentSnapshot())).toMatch(/эту запись/)
    finishQuest()
    expect(app().config).toEqual(good)
  }
})

describe('диалог очереди', () => {
  beforeEach(() => {
    app().loadConfig(stateAfter('vlan', 'v6'))
    openWindow('queues')
    clickTarget('win:queues/simple/btn:add')
  })
  const save = (values: Record<string, string>) => {
    for (const [key, value] of Object.entries(values)) setField(`dlg:simple-queue/field:${key}`, value)
    clickTarget('dlg:simple-queue/btn:ok')
  }

  it('имя интерфейса хранит по id, а скорость пишет коротко', () => {
    save({ target: 'vlan20-guest', uploadLimit: '10000000', downloadLimit: 'unlimited' })
    expect(app().config.queues).toEqual([{ id: 'queue:1', name: 'queue1', target: 'vlan:1', uploadLimit: '10M', downloadLimit: '', disabled: false, comment: '' }])
    openRow('win:queues/simple/row:queue:1')
    expect(app().windows.find((w) => w.defId === 'simple-queue')?.draft).toMatchObject({ target: 'vlan20-guest', downloadLimit: 'unlimited' })
  })

  it.each([
    [{ target: '' }, /target/],
    [{ target: 'гости' }, /Error in Target/],
    [{ target: '192.168.20.0/24', uploadLimit: '10 Mbit' }, /Error in Max Limit/],
  ])('не принимает %j', (values, text) => {
    save(values as Record<string, string>)
    expect(app().message?.text).toMatch(text)
    expect(app().config.queues).toEqual([])
  })
})

it.each([['10M', 10_000_000, '10M'], ['512k', 512_000, '512k'], ['1500k', 1_500_000, '1500k'], ['1000k', 1_000_000, '1M'], ['10', 10, '10'], ['0', 0, '']])('скорость %s', (text, bits, short) => {
  expect(parseSpeed(text)).toBe(bits)
  expect(speedText(bits)).toBe(short)
})
