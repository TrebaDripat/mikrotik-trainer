import { beforeEach, describe, expect, it } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, currentCtx, openWindow, setField } from './actions'
import { windowDef } from './lookup'
import { advance, NEW_RUN, type ToolRun } from './tool'

const app = () => useApp.getState()
const draftOf = (id: string) => app().windows.find((w) => w.key === `window:${id}`)!.draft
const start = (id: string, fields: Record<string, string>) => {
  openWindow(id)
  for (const [key, value] of Object.entries(fields)) setField(`win:${id}/field:${key}`, value)
  clickTarget(`win:${id}/btn:start`)
}
/** Прокрутить инструмент на столько шагов, как это делает окно по таймеру. */
const run = (id: string, steps: number, from: ToolRun = NEW_RUN) => {
  const tool = windowDef(id).tool!
  let state = from
  for (let i = 0; i < steps; i++) state = advance(tool, state, draftOf(id), currentCtx())
  return { ...state, summary: tool.summary(state.rows) }
}

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true)
  app().loadConfig(stateAfter('vlan', 'v6'))
})

describe('окна-инструменты', () => {
  it('Ping идёт, пока чинят роутер, и сразу видит починку', () => {
    app().changeConfig((config) => ({ ...config, dhcpClients: config.dhcpClients.map((client) => ({ ...client, disabled: true })) }))
    start('ping', { to: PLAN.publicDns })
    const before = run('ping', 2)
    expect(before.rows.map((row) => row.cells.status)).toEqual(['no route to host', 'no route to host'])
    app().undo()
    const after = run('ping', 2, before)
    expect(after.rows.map((row) => row.cells.status)).toEqual(['no route to host', 'no route to host', '', ''])
    expect(after.summary.slice(0, 2)).toEqual(['2 of 4 packets received', '50% packet loss'])
    expect(after.done).toBe(false)
  })

  it('Packet Count останавливает Ping, IP Scan кончается сам, Torch обновляет те же строки', () => {
    start('ping', { to: PLAN.lanGateway, count: '3' })
    expect(run('ping', 9)).toMatchObject({ done: true, rows: { length: 3 }, summary: ['3 of 3 packets received', '0% packet loss', 'Min: 0 ms', 'Avg: 0 ms', 'Max: 0 ms'] })
    start('ip-scan', { iface: 'bridge:1' })
    expect(run('ip-scan', 9)).toMatchObject({ done: true, rows: { length: 3 } })
    start('torch', { iface: 'bridge:1' })
    const rows = run('torch', 20).rows
    expect(rows).toHaveLength(5)
    expect(rows[0]?.cells).toMatchObject({ vlan: '20' })
  })

  it('Torch на порту провайдера видит после NAT только адрес роутера', () => {
    start('torch', { iface: 'ether1' })
    expect(run('torch', 9).rows.every((row) => row.cells.dst!.startsWith(PLAN.wanAddress))).toBe(true)
    app().changeConfig((config) => ({ ...config, nat: [] }))
    expect(run('torch', 9).rows.some((row) => row.cells.dst!.startsWith('192.168.88.'))).toBe(true)
  })

  it('без адреса не запускается, а правка поля останавливает', () => {
    start('ping', { to: '' })
    expect(app().message?.kind).toBe('info')
    expect(draftOf('ping').running).toBeFalsy()
    app().setMessage(null)
    start('ping', { to: PLAN.siteName })
    expect(draftOf('ping').running).toBe(true)
    setField('win:ping/field:to', PLAN.publicDns)
    expect(draftOf('ping').running).toBe(false)
  })
})
