import { describe, expect, it } from 'vitest'
import { removeItem, updateItem } from '@/core/router/edit'
import { createInitialConfig } from '@/core/router/initial'
import { stateAfter, stateBefore } from '@/core/router/presets'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { QUESTS } from '@/shared/quests'
import { linkNet, nodeStates, probesOf } from './health'
import { LINKS, NODES } from './scheme'
import { runProbe } from '@/core/sim/evaluate'

/** Первые шесть квестов строят сеть с нуля. Остальные работают уже с зелёным узлом и добавляют ему свою проверку. */
const BUILDING = QUESTS.filter((quest) => quest.number <= 6)
const ADDING = QUESTS.filter((quest) => quest.number > 6)

const versions: RosVersion[] = ['v6', 'v7']
const without = (config: RouterConfig) => updateItem(config, 'nat', 'nat:1', { disabled: true })

describe.each(versions)('узлы схемы в %s', (version) => {
  it('пустой роутер — всё серое', () => {
    expect(new Set(Object.values(nodeStates(createInitialConfig(), version, [])))).toEqual(new Set(['idle']))
  })

  it.each(BUILDING)('после квеста «$title» загорается его узел', ({ id, node }) => {
    expect(nodeStates(stateBefore(id, version), version, [])[node]).toBe('idle')
    expect(nodeStates(stateAfter(id, version), version, [])[node]).toBe('ok')
  })

  it.each(ADDING)('квест «$title» добавляет узлу проверку, и она проходит', ({ id, node, probes }) => {
    const done = stateAfter(id, version)
    expect(probes.every((probe) => runProbe(probe, stateBefore(id, version), version).ok)).toBe(false)
    expect(probes.every((probe) => runProbe(probe, done, version).ok)).toBe(true)
    expect(probesOf(NODES.find((item) => item.id === node)!, done, version)).toEqual(expect.arrayContaining(probes))
    expect(nodeStates(done, version, [])[node]).toBe('ok')
  })

  it('после шести квестов зелёное всё', () => {
    expect(new Set(Object.values(nodeStates(stateAfter('vlan', version), version, [])))).toEqual(new Set(['ok']))
  })
})

describe('красный узел', () => {
  const good = stateAfter('nat', 'v6')

  it('работал и сломался после правки', () => {
    expect(nodeStates(without(good), 'v6', [good])).toMatchObject({ internet: 'broken', router: 'ok', laptop: 'ok', camera: 'idle' })
  })

  it('помнит успех и через несколько правок, а после починки снова зелёный', () => {
    const past = [good, without(good)]
    expect(nodeStates(removeItem(without(good), 'nat', 'nat:1'), 'v6', past).internet).toBe('broken')
    expect(nodeStates({ ...good }, 'v6', past).internet).toBe('ok')
  })

  it('не появляется, когда роутер поставили в готовое состояние: истории нет, прошлое забыто', () => {
    expect(nodeStates(stateBefore('nat', 'v6'), 'v6', []).internet).toBe('idle')
  })

  it('не появляется от одного переключения версии: Wi-Fi в v7 ещё не настраивали', () => {
    const wifi = stateAfter('wifi', 'v6')
    const renamed = updateItem(wifi, 'ifaces', 'ether5', { name: 'ether5-ap' })
    expect(nodeStates(renamed, 'v6', [wifi]).phone).toBe('ok')
    expect(nodeStates(renamed, 'v7', [wifi]).phone).toBe('idle')
  })
})

describe('цвет проводов', () => {
  const nets = (config: RouterConfig, version: RosVersion) => LINKS.map((link) => linkNet(link, config, version))

  it('показывает, в какой сети сидит устройство', () => {
    expect(nets(createInitialConfig(), 'v6')).toEqual(['off', 'off', 'off', 'off', 'off'])
    for (const version of versions) expect(nets(stateAfter('vlan', version), version)).toEqual(['wan', 'lan', 'lan', 'lan', 'guest'])
  })

  it('гость без VLAN Filtering выглядит как свой: он и попал в домашнюю сеть', () => {
    expect(nets(updateItem(stateAfter('vlan', 'v6'), 'ifaces', 'bridge:1', { vlanFiltering: false }), 'v6').at(-1)).toBe('lan')
  })
})

it('у каждого узла есть связь с роутером и свои проверки, а проверки квеста относятся к узлам схемы', () => {
  expect(NODES.filter((node) => node.id !== 'router').map((node) => node.id)).toEqual(LINKS.map((link) => link.to))
  const checked = NODES.flatMap((node) => [...node.probes, ...(node.extra ?? [])])
  expect(QUESTS.flatMap((quest) => quest.probes).filter((id) => !checked.includes(id))).toEqual([])
})
