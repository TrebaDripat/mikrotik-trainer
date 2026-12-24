import { describe, expect, it } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { runtimeOf } from '@/core/router/runtime'
import type { RosVersion, StaticRoute } from '@/core/router/types'
import { MENU } from '@/modules/winbox/config/menu'
import { MAC, PLAN } from '@/shared/net/plan'
import { CHECK_IDS } from '../logic/router-checks'
import { ONLY_IN, TRAINER_WINDOWS, type TrainerLink } from '../trainer'
import { FLAGS, ROUTE_FLAGS } from './flags'
import { MOVE_GROUPS, MOVES } from './moves'
import { TROUBLES } from './troubles'
import type { Place } from './types'
import { WINBOX_ROWS } from './winbox4'

const VERSIONS: RosVersion[] = ['v6', 'v7']

/** Как вкладка подписана на экране: путь в тексте и кнопка должны вести в одно и то же место. */
const TAB_LABELS: Record<string, string> = {
  bridge: 'Bridge',
  ports: 'Ports',
  vlans: 'VLANs',
  dhcp: 'DHCP',
  networks: 'Networks',
  leases: 'Leases',
  filter: 'Filter Rules',
  nat: 'NAT',
  'wifi-interfaces': 'WiFi Interfaces',
  'security-profiles': 'Security Profiles',
  wifi: 'WiFi',
  configuration: 'Configuration',
  channel: 'Channel',
  security: 'Security',
  datapath: 'Datapath',
  interface: 'Interfaces',
}
const WINDOW_LABELS: Record<string, string> = {
  ping: 'Ping',
  log: 'Log',
  interfaces: 'Interfaces',
  bridge: 'Bridge',
  addresses: 'Addresses',
  'dhcp-client': 'DHCP Client',
  'dhcp-server': 'DHCP Server',
  firewall: 'Firewall',
  pool: 'Pool',
  routes: 'Routes',
  wireless: 'Wireless',
  wifi: 'WiFi',
}
/** В v6 пункт появляется только с дополнительным пакетом, поэтому в меню тренажёра его нет. */
const NEEDS_PACKAGE: Record<RosVersion, string[]> = { v6: ['NTP Server'], v7: [] }

const places: { from: string; version: RosVersion; place: Place }[] = [
  ...MOVES.flatMap((row) => VERSIONS.map((version) => ({ from: `${row.id}:${version}`, version, place: 'both' in row ? row.both : row[version] }))),
  ...TROUBLES.flatMap((trouble) => VERSIONS.flatMap((version) => trouble.steps(version).map((step) => ({ from: `${trouble.id}/${step.id}:${version}`, version, place: step })))),
]

/** Все строки, которые увидит ученик. */
const strings = (value: unknown): string[] => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [])
const texts = strings([MOVES, WINBOX_ROWS, FLAGS, ROUTE_FLAGS, ...TROUBLES.map((trouble) => [trouble, ...VERSIONS.map(trouble.steps)])])

describe('таблицы', () => {
  it('в каждой строке заполнены обе стороны', () => {
    const empty = places.filter(({ place }) => place.path.length === 0 && !('where' in place ? place.where : place.detail))
    expect(empty).toEqual([])
    expect(WINBOX_ROWS.filter((row) => !row.v3 || !row.v4)).toEqual([])
  })

  it('строк достаточно, id не повторяются, группы не пустые', () => {
    const moved = MOVES.filter((row) => !('both' in row))
    expect(moved.length).toBeGreaterThanOrEqual(16)
    expect(WINBOX_ROWS.length).toBeGreaterThanOrEqual(8)
    const ids = [...MOVES, ...WINBOX_ROWS].map((row) => row.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const group of MOVE_GROUPS) expect(MOVES.filter((row) => row.group === group.id), group.title).not.toHaveLength(0)
  })

  it('строка «переехало» действительно чем-то отличается в v6 и v7', () => {
    for (const row of MOVES) if (!('both' in row)) expect([row.v6.path, row.v6.detail], row.id).not.toEqual([row.v7.path, row.v7.detail])
  })
})

describe('дороги и кнопки', () => {
  it.each(places.filter(({ place }) => place.path.length > 0))('$from: такой путь есть в меню тренажёра', ({ version, place }) => {
    const [first, second] = place.path
    const item = MENU[version].find((entry) => entry.label === first)
    expect(item, first).toBeDefined()
    // Путь из одного слова - это весь раздел меню.
    if (item?.children && second && !NEEDS_PACKAGE[version].includes(second)) expect(item.children.map((child) => child.label)).toContain(second)
  })

  const links = places.flatMap(({ from, version, place }) => (place.open ? [{ from, version, path: place.path, open: place.open as TrainerLink }] : []))
  it.each(links)('$from: кнопка открывает то же место, что и путь', ({ version, path, open }) => {
    const tabs: readonly string[] = TRAINER_WINDOWS[open.window]
    expect(ONLY_IN[open.window] ?? version).toBe(version)
    expect(path).toContain(WINDOW_LABELS[open.window])
    // Окно с вкладками открываем сразу на нужной.
    expect(open.tab === undefined ? [] : [open.tab]).toEqual(tabs.length === 0 ? [] : [expect.toBeOneOf([...tabs])])
    if (open.tab && path.length > 1) expect(path.at(-1)).toBe(TAB_LABELS[open.tab])
  })
})

describe('списки проверок', () => {
  it.each(TROUBLES.flatMap((trouble) => VERSIONS.map((version) => ({ id: trouble.id, version, steps: trouble.steps(version) }))))('$id, $version: пункты полные', ({ steps }) => {
    expect(steps.length).toBeGreaterThanOrEqual(5)
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length)
    for (const step of steps) {
      expect(step.otherwise.length, step.id).toBeGreaterThan(0)
      if (step.picture.kind === 'list') for (const row of step.picture.rows) expect(row.cells, step.id).toHaveLength(step.picture.columns.length)
    }
  })

  it('каждый вопрос к роутеру тренажёра задан хотя бы в одном пункте', () => {
    const asked = new Set(TROUBLES.flatMap((trouble) => VERSIONS.flatMap((version) => trouble.steps(version).map((step) => step.check))))
    expect(CHECK_IDS.filter((id) => !asked.has(id))).toEqual([])
  })
})

describe('правда', () => {
  it('флаги маршрутов те же, что показывает роутер тренажёра', () => {
    const route = (n: number, net: number, gateway: string, distance = 1): StaticRoute => ({ id: `routes:${n}`, dstAddress: `10.${net}.0.0/16`, gateway, distance, checkGateway: '', disabled: false, comment: '' })
    for (const version of VERSIONS) {
      const config = { ...stateAfter('base', version), routes: [route(1, 1, '192.168.88.7'), route(2, 1, '192.168.88.8', 5), route(3, 2, '172.16.0.1')] }
      const seen = new Set(runtimeOf(config, version).routes.map((item) => item.flags))
      expect(new Set(ROUTE_FLAGS.map((row) => row[version]))).toEqual(seen)
    }
  })

  it('адреса на рисунках и в текстах взяты из учебной сети', () => {
    const network = JSON.stringify([PLAN, MAC, ...VERSIONS.map((version) => [stateAfter('vlan', version), runtimeOf(stateAfter('vlan', version), version)])])
    const found = texts.flatMap((text) => text.match(/\d{1,3}(?:\.\d{1,3}){3}|(?:[0-9A-F]{2}:){5}[0-9A-F]{2}/g) ?? [])
    expect(found.length).toBeGreaterThan(30)
    expect(found.filter((address) => !network.includes(address))).toEqual([])
  })

  it('никаких консольных команд, восклицаний и дефисов вместо тире', () => {
    expect(texts.filter((text) => /ipconfig|nslookup|(?:^|\s)\/(?:ip|interface|system|tool|routing)\b/i.test(text))).toEqual([])
    expect(texts.filter((text) => text.includes('!') || text.includes(' - ') || text.includes('"'))).toEqual([])
  })
})
