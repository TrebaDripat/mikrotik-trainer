import { describe, expect, it } from 'vitest'
import { addItem, moveBefore, updateItem } from '@/core/router/edit'
import { filterRule, stateAfter, stateBefore } from '@/core/router/presets'
import type { FilterRule, RouterConfig, SimpleQueue } from '@/core/router/types'
import { runProbe } from '../evaluate'
import { guestSpeed } from './guest-speed'

const ready = stateAfter('queue', 'v6')
const probe = (config: RouterConfig) => runProbe('guest-speed', config, 'v6')
const queue = (patch: Partial<SimpleQueue>) => updateItem(ready, 'queues', 'queue:1', patch)
/** fasttrack стоит там же, где на заводской настройке: перед accept для знакомых соединений в forward. */
const fasttrack = (patch: Partial<FilterRule> = {}) => {
  const rule = filterRule(ready, { chain: 'forward', connectionState: ['established', 'related'], action: 'fasttrack connection', ...patch })
  return moveBefore(addItem(ready, 'filter', rule), 'filter', rule.id, 'filter:5')
}

describe('guest-speed', () => {
  it('после квеста гость под лимитом', () => {
    for (const version of ['v6', 'v7'] as const) {
      expect(runProbe('guest-speed', stateAfter('queue', version), version)).toMatchObject({ ok: true, stoppedAt: null, summary: expect.stringContaining('10 Мбит/с в каждую сторону') })
    }
    expect(probe(queue({ target: 'vlan:1' })).ok).toBe(true)
  })

  it('на схеме появляется с первой очередью', () => {
    const before = stateBefore('queue', 'v6')
    expect(guestSpeed.applies(before, 'v6')).toBe(false)
    expect(guestSpeed.applies(ready, 'v6')).toBe(true)
    expect(probe(before)).toMatchObject({ ok: false, summary: expect.stringContaining('никто не ограничивает') })
  })

  it.each<[string, Partial<SimpleQueue>, RegExp, RegExp]>([
    ['очередь на чужую сеть', { target: '192.168.88.0/24' }, /следит за 192\.168\.88\.0\/24, а гость живёт на 192\.168\.20\.254/, /Target 192\.168\.20\.0\/24/],
    ['очередь на мост', { target: 'bridge:1' }, /следит за bridge-lan/, /Target/],
    ['очередь выключена', { disabled: true }, /выключена/, /синюю галочку/],
    ['лимитов нет', { uploadLimit: '', downloadLimit: '' }, /везде unlimited/, /в обеих колонках/],
    ['только отправка', { downloadLimit: '' }, /скачивать гость может/, /Target Download/],
    ['забыта буква M', { downloadLimit: '10' }, /10 бит\/с/, /10M/],
  ])('%s', (_name, patch, summary, fix) => {
    expect(probe(queue(patch))).toMatchObject({ ok: false, stoppedAt: 'router', summary: expect.stringMatching(summary), fix: expect.stringMatching(fix) })
  })

  it('работает первая подходящая очередь сверху', () => {
    const free = addItem(ready, 'queues', { ...ready.queues[0]!, id: 'queue:2', name: 'free', uploadLimit: '', downloadLimit: '' })
    expect(probe(free).ok).toBe(true)
    expect(probe(moveBefore(free, 'queues', 'queue:2', 'queue:1'))).toMatchObject({ ok: false, summary: expect.stringContaining('free') })
  })

  it('fasttrack пускает гостя мимо, а выключенный, чужой и опоздавший — нет', () => {
    expect(probe(fasttrack())).toMatchObject({ ok: false, summary: expect.stringContaining('fasttrack connection'), fix: expect.stringMatching(/правило #4 /) })
    expect(probe(fasttrack({ disabled: true })).ok).toBe(true)
    expect(probe(fasttrack({ inIfaceId: 'bridge:1' })).ok).toBe(true)
    const late = filterRule(ready, { chain: 'forward', connectionState: ['established', 'related'], action: 'fasttrack connection' })
    expect(probe(addItem(ready, 'filter', late)).ok).toBe(true)
  })

  it('гость без адреса: сначала чинят адрес', () => {
    expect(probe(updateItem(ready, 'dhcpServers', 'dhcp:2', { disabled: true }))).toMatchObject({ ok: false, fix: expect.stringContaining('DHCP Server') })
  })
})
