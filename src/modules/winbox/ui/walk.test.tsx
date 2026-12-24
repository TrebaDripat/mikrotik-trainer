import { useState } from 'react'
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { useApp } from '@/store'
import { openDialog, openWindow } from '../engine/actions'
import type { FieldDef } from '../engine/types'
import WinboxModule from '../index'
import { CtxProvider, PopupLayer } from './context'
import { Field } from './fields/Field'
import { find, learner, need } from './walk'

const app = () => useApp.getState()
const draftOf = (key: string) => app().windows.find((w) => w.key === key)?.draft ?? {}
const inNat = (key: string) => `dlg:nat-rule/field:${key}`

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe('поля диалога', () => {
  beforeEach(() => {
    render(<WinboxModule />)
    act(() => openDialog('nat-rule'))
  })

  it('список выбирают мышкой и стрелками, а щелчок мимо ничего не меняет', async () => {
    const user = learner()
    await user.click(need(inNat('chain')))
    expect(find(`${inNat('chain')}/opt:srcnat`)).toBeInTheDocument()
    await user.click(need(inNat('srcAddress')))
    expect(find(`${inNat('chain')}/opt:srcnat`)).toBeNull()
    expect(draftOf('dialog:nat-rule').chain).toBe('dstnat')

    act(() => need(inNat('chain')).focus())
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(draftOf('dialog:nat-rule').chain).toBe('srcnat')
    // Escape закрывает только список, а не диалог под ним.
    await user.keyboard('{ArrowDown}{Escape}')
    expect(find(`${inNat('chain')}/opt:srcnat`)).toBeNull()
    expect(find('dlg:nat-rule/btn:ok')).toBeInTheDocument()
  })

  it('необязательное поле открывается щелчком, а стрелка вверх убирает и значение, и «!»', async () => {
    const user = learner()
    const field = inNat('srcAddress')
    expect(find(`${field}/not`)).toBeNull()
    await user.type(need(field), '192.168.88.0/24')
    await user.click(need(`${field}/not`))
    expect(draftOf('dialog:nat-rule')).toMatchObject({ srcAddress: '192.168.88.0/24', not: ['srcAddress'] })
    await user.click(need(`${field}/arrow`))
    expect(draftOf('dialog:nat-rule')).toMatchObject({ srcAddress: '', not: [] })
    expect(find(`${field}/not`)).toBeNull()
  })

  it('порт серый, пока не выбран протокол', async () => {
    const user = learner()
    await user.type(need(inNat('dstPort')), '80')
    expect(draftOf('dialog:nat-rule').dstPort).toBe('')
    await user.click(need(`${inNat('protocol')}/arrow`))
    await user.click(need(`${inNat('protocol')}/opt:tcp`))
    await user.type(need(inNat('dstPort')), '80')
    expect(draftOf('dialog:nat-rule').dstPort).toBe('80')
  })

  it('ошибка показывается окном, Escape закрывает его, но не диалог', async () => {
    const user = learner()
    await user.click(need('dlg:nat-rule/tab:action'))
    await user.click(need(inNat('action')))
    await user.click(need(`${inNat('action')}/opt:masquerade`))
    await user.click(need('dlg:nat-rule/btn:ok'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('masquerade action must be in srcnat chain')
    expect(app().config.nat).toHaveLength(0)
    await user.keyboard('{Escape}')
    expect(find('msg/ok')).toBeNull()
    // Фокус вернулся на кнопку, с которой всё началось: можно исправить поле и нажать её снова.
    expect(find('dlg:nat-rule/btn:ok')).toHaveFocus()
  })
})

describe('список', () => {
  beforeEach(() => {
    app().loadConfig(stateAfter('forward', 'v6'))
    render(<WinboxModule />)
    act(() => openWindow('firewall', 'nat'))
  })
  const order = () => app().config.nat.map((rule) => rule.id)

  it('правило переставляют мышкой и клавишами Alt со стрелками', async () => {
    const user = learner()
    const first = need('win:firewall/nat/row:nat:1')
    const second = need('win:firewall/nat/row:nat:2')
    await user.pointer([{ keys: '[MouseLeft>]', target: second }, { target: first }, { keys: '[/MouseLeft]', target: first }])
    expect(order()).toEqual(['nat:2', 'nat:1'])

    await user.click(need('win:firewall/nat/row:nat:2'))
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}')
    expect(order()).toEqual(['nat:1', 'nat:2'])
    // Фокус остался на строке: можно двигать дальше.
    expect(need('win:firewall/nat/row:nat:2')).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(app().windows.find((w) => w.key === 'dialog:nat-rule')?.itemId).toBe('nat:2')
  })

  it('обычный щелчок с дрожащей рукой порядок не меняет', async () => {
    const user = learner()
    const row = need('win:firewall/nat/row:nat:1')
    await user.pointer([{ keys: '[MouseLeft>]', target: row }, { target: row }, { keys: '[/MouseLeft]', target: row }])
    expect(order()).toEqual(['nat:1', 'nat:2'])
    expect(app().past).toHaveLength(0)
  })

  it('Find прячет лишние строки и честно пишет, сколько спрятал', async () => {
    const user = learner()
    await user.type(need('win:firewall/nat/find'), 'masq')
    expect(find('win:firewall/nat/row:nat:1')).toBeInTheDocument()
    expect(find('win:firewall/nat/row:nat:2')).toBeNull()
    expect(screen.getByText('1 item out of 2')).toBeInTheDocument()
  })
})

it('кнопок, которых нет в WinBox, нет и здесь', () => {
  app().loadConfig(stateAfter('vlan', 'v6'))
  render(<WinboxModule />)
  const buttons = (base: string, ids: string[]) => ids.filter((id) => find(`${base}/btn:${id}`))
  // Гнездо и радио не скопируешь и не удалишь, виртуальную точку можно.
  act(() => openDialog('ether', { itemId: 'ether2' }))
  expect(buttons('dlg:ether', ['disable', 'comment', 'copy', 'remove'])).toEqual(['disable', 'comment'])
  act(() => openDialog('wlan', { itemId: 'wlan1' }))
  expect(buttons('dlg:wlan', ['disable', 'copy', 'remove'])).toEqual(['disable'])
  act(() => openDialog('wlan', { itemId: 'vap:1' }))
  expect(buttons('dlg:wlan', ['disable', 'copy', 'remove'])).toEqual(['disable', 'copy', 'remove'])
  // Пул и сеть DHCP не выключаются.
  act(() => openWindow('pool'))
  expect(buttons('win:pool/pools', ['remove', 'enable', 'disable', 'comment'])).toEqual(['remove', 'comment'])
  act(() => openDialog('dhcp-network', { itemId: 'dhcp-net:1' }))
  expect(buttons('dlg:dhcp-network', ['disable', 'comment', 'copy', 'remove'])).toEqual(['comment', 'copy', 'remove'])
})

describe('рама', () => {
  it('открывает окно, которое попросила шпаргалка, до входа в раздел и после', () => {
    app().requestWindow('firewall', 'nat')
    render(<WinboxModule />)
    expect(app().windows).toMatchObject([{ key: 'window:firewall', tab: 'nat' }])
    expect(app().pendingWindow).toBeNull()
    act(() => app().setWindows(() => []))
    act(() => app().requestWindow('firewall'))
    expect(app().windows).toHaveLength(1)
  })

  it('подменю закрывает щелчок по рабочей области, но не кнопки тренера снаружи макета', async () => {
    const user = learner()
    render(
      <>
        <WinboxModule />
        <button type="button">снаружи</button>
      </>,
    )
    await user.click(need('menu:ip'))
    await user.click(screen.getByText('снаружи'))
    expect(find('menu:ip.firewall')).toBeInTheDocument()
    await user.click(screen.getByText('Session:'))
    expect(find('menu:ip.firewall')).toBeNull()
  })

  it('Safe Mode возвращает настройки, когда связь оборвалась', async () => {
    const user = learner()
    app().loadConfig(stateAfter('nat', 'v6'))
    render(<WinboxModule />)
    act(() => openWindow('firewall', 'nat'))
    await user.click(need('bar:safe'))
    await user.click(need('win:firewall/nat/row:nat:1'))
    await user.click(need('win:firewall/nat/btn:remove'))
    expect(app().config.nat).toHaveLength(0)
    await user.click(need('bar:drop'))
    expect(app().config.nat).toHaveLength(1)
    expect(need('bar:safe')).toHaveAttribute('aria-pressed', 'false')
  })
})

/** Поле само по себе: диалоги с такими полями пишут другие части, а сломаться оно может и без них. */
function Bench({ field }: { field: FieldDef }) {
  const draft = useApp((s) => s.windows[0]?.draft ?? {})
  const [layer, setLayer] = useState<HTMLElement | null>(null)
  return (
    <CtxProvider>
      <PopupLayer value={layer}>
        <Field host="dlg:bench" field={field} draft={draft} />
        <div ref={setLayer} />
      </PopupLayer>
    </CtxProvider>
  )
}

describe('поля с несколькими значениями', () => {
  const address = 'dlg:bench/field:list'
  const list = () => draftOf('dialog:bench').list
  const show = (field: FieldDef, value: string[]) => {
    app().setWindows(() => [{ key: 'dialog:bench', kind: 'dialog', defId: 'bench', x: 0, y: 0, z: 1, maximized: false, tab: '', selected: null, itemId: null, draft: { list: value }, touched: [] }])
    render(<Bench field={field} />)
  }
  const options = ['bridge', 'ether5', 'wlan1'].map((value) => ({ value, label: value }))

  it('пустая строка не попадает в черновик, а лишнюю убирает стрелка вверх', async () => {
    const user = learner()
    show({ kind: 'multi', key: 'list', label: 'Tagged', hint: '', options: () => options }, [])
    await user.click(need(`${address}/more`))
    expect(list()).toEqual([])
    await user.click(need(`${address}/item:0/opt:bridge`))
    await user.click(need(`${address}/more`))
    await user.click(need(`${address}/item:1/opt:ether5`))
    expect(list()).toEqual(['bridge', 'ether5'])
    await user.click(need(`${address}/less:0`))
    expect(list()).toEqual(['ether5'])
    // «Показать» пишет прямо в черновик: поле обязано ему поверить.
    act(() => app().setWindows((windows) => windows.map((w) => ({ ...w, draft: { list: ['wlan1', 'bridge'] } }))))
    expect(need(`${address}/item:0`)).toHaveTextContent('wlan1')
    expect(need(`${address}/item:1`)).toHaveTextContent('bridge')
  })

  it('в текстовой строке можно стереть всё и написать заново, соседняя при этом не прыгает', async () => {
    const user = learner()
    show({ kind: 'multi', key: 'list', label: 'Servers', hint: '' }, ['1.1.1.1', '8.8.8.8'])
    await user.clear(need(`${address}/item:0`))
    expect(list()).toEqual(['8.8.8.8'])
    await user.type(need(`${address}/item:0`), '9.9.9.9')
    expect(list()).toEqual(['9.9.9.9', '8.8.8.8'])
  })

  it('галочки пишутся в порядке списка, а не в порядке щелчков', async () => {
    const user = learner()
    show({ kind: 'checks', key: 'list', label: 'Connection State', hint: '', optional: true, options }, [])
    await user.click(need(`${address}/opt:wlan1`))
    await user.click(need(`${address}/opt:bridge`))
    expect(list()).toEqual(['bridge', 'wlan1'])
    await user.click(need(`${address}/arrow`))
    expect(list()).toEqual([])
  })
})
