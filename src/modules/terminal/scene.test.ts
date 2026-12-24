import { describe, expect, it } from 'vitest'
import { plain, play } from '@/shared/bench'
import { shopServer, stopUnit, textOf, type Machine } from '@/core/shell'
import type { Container, DockerState } from '@/core/shell/docker/types'
import { useTerminal } from './bench'
import { cardOf } from './details'
import { busyMorning, FAILED_COUNT } from './logs'
import { ASKS, viewOf, type HostPart } from './scene'

const { config } = useTerminal
const healthy = shopServer()
const seen = (m: Machine, id: HostPart) => viewOf(m, 'catalog', false).parts.find((part) => part.id === id)!.seen
const after = (m: Machine, ...lines: string[]) => play(config, m, lines).state
const fixes = config.defs.filter((def) => def.kind === 'fix')

describe('картинка сервера', () => {
  it('здоровый магазин: всё горит, посылка доходит и возвращается', () => {
    const { parts, door, got, stops, why } = viewOf(healthy, 'catalog', false)
    expect([door, ...parts.map((part) => part.seen)].map(({ lamp }) => lamp)).toEqual(['ok', 'ok', 'ok', 'ok'])
    expect(stops).toEqual(['client', 'door', 'nginx', 'api', 'db', 'client'])
    expect([got.text, why]).toEqual(['Каталог, 3 товара', null])
    expect(viewOf(healthy, 'home', false).stops).toEqual(['client', 'door', 'nginx', 'client'])
    expect(viewOf(healthy, 'order', false).got.text).toBe('Заказ № 2049 принят')
  })

  it('api остановлен: посылка застряла на нём, покупатель видит 502, главная жива', () => {
    const { m } = stopUnit(healthy, 'shop-api')
    expect(seen(m, 'api')).toEqual({ lamp: 'off', word: 'не запущен', facts: [] })
    expect(viewOf(m, 'catalog', false)).toMatchObject({ got: { ok: false, text: '502 Bad Gateway' }, why: 'на порту 8080 никто не отвечает' })
    expect(viewOf(m, 'catalog', false).stops.at(-1)).toBe('api')
    expect(viewOf(m, 'home', false).got.ok).toBe(true)
  })

  it('меняется от команд: порт, версия и процент диска те же, что в терминале', () => {
    expect(seen(healthy, 'api').facts).toEqual(['порт 8080', 'версия 1.4.2'])
    const fresh = after(healthy, "sudo sed -i 's/1.4.2/1.5.0/' /opt/shop/app.py", 'sudo systemctl restart shop-api')
    expect(seen(fresh, 'api').facts).toContain('версия 1.5.0')
    const df = plain(config.run(healthy, 'df -h /').out)
    expect(df).toContain(`${viewOf(healthy, 'home', false).tanks[0]!.percent}%`)
  })

  it.each(fixes.map((def) => [def.id, def] as const))('во время поломки %s показывает только то, что видит покупатель', (_, def) => {
    const broken = def.start()
    if (broken.docker) return
    for (const { value } of ASKS) {
      const { door, parts, tanks, stops, why } = viewOf(broken, value, true)
      const calm = viewOf(healthy, value, true)
      expect({ door, parts, tanks, stops, why }).toEqual({ door: calm.door, parts: calm.parts, tanks: calm.tanks, stops: calm.stops, why: calm.why })
    }
    for (const id of ['client', 'door', 'nginx', 'api', 'db', 'disk', 'memory'] as const) expect(cardOf(broken, id, true)).toEqual(cardOf(healthy, id, true))
  })

  it('контейнеры берёт из Docker, а место посылки находит по их делу', () => {
    // Только то, что читает картинка: остальное у контейнера - забота Docker.
    const box = (name: string, image: string, more: Partial<Container> = {}) => ({ name, image, command: '', state: 'running', exitCode: 0, oom: false, health: 'none', ports: [], mounts: [], ...more }) as unknown as Container
    const containers = [
      box('shop-web', 'nginx:1.29', { ports: [{ ip: '0.0.0.0', host: 8081, inner: 80 }] }),
      box('shop-db', 'postgres:17', { mounts: [{ kind: 'volume', from: 'shop-data', to: '/var/lib/postgresql/data', readonly: false }] }),
      box('shop-api', 'registry.shop.example/api:1.4.2', { state: 'exited', exitCode: 1 }),
    ]
    const gone = (name: string) => !/nginx|postgresql|shop-/.test(name)
    const m: Machine = {
      ...healthy,
      procs: healthy.procs.filter((proc) => gone(proc.unit ?? '')),
      units: Object.fromEntries(Object.entries(healthy.units).filter(([name]) => gone(name))),
      disk: Object.fromEntries(Object.entries(healthy.disk).filter(([path]) => !path.includes('/systemd/system/') || gone(path))),
      docker: { containers } as unknown as DockerState,
    }
    const { parts, boxes, stops } = viewOf(m, 'catalog', false)
    expect(parts).toEqual([])
    expect(boxes!.map(({ name, image, seen: { word }, ports, stores }) => [name, image, word, ports.join(), stores.join()])).toEqual([
      ['shop-web', 'nginx:1.29', 'работает', '8081→80', ''],
      ['shop-db', 'postgres:17', 'работает', '', 'shop-data'],
      ['shop-api', 'api:1.4.2', 'упал, код 1', '', ''],
    ])
    expect(stops.at(-1)).toBe('box:shop-web')
    expect(viewOf(m, 'catalog', true).boxes!.every((item) => item.seen.lamp === 'unknown' && item.ports.length === 0)).toBe(true)
  })
})

describe('ловушки заданий', () => {
  const broken = (id: string) => config.defs.find((def) => def.id === id)!.start()

  it('disk-full: удалённый журнал места не отдаёт, пока программа его держит', () => {
    const removed = after(broken('disk-full'), 'sudo rm /var/log/shop/worker-debug.log')
    expect(viewOf(removed, 'order', false)).toMatchObject({ got: { ok: false }, tanks: [{ percent: 100, alarm: true }, {}, {}] })
    expect(viewOf(after(removed, 'sudo systemctl restart shop-worker'), 'order', false).got.ok).toBe(true)
  })

  it('port-busy: до ремонта отвечает старая версия, и картинка знает, что её запустили руками', () => {
    const m = broken('port-busy')
    expect(plain(config.run(m, 'curl -sS https://shop.example/api/version').out)).toBe('{"version":"1.4.2"}\n')
    expect(seen(m, 'api')).toEqual({ lamp: 'bad', word: 'запущен руками', facts: ['порт 8080', 'версия 1.4.2'] })
  })

  it('memory-hog: покупатель ждёт десять секунд, а после ремонта не ждёт', () => {
    const m = broken('memory-hog')
    expect(Math.round(viewOf(m, 'catalog', false).wait)).toBe(10)
    expect(viewOf(after(m, 'pkill -f report.py'), 'catalog', false).wait).toBeLessThan(0.2)
  })

  it('read-logs: в журналах сотни строк, и ошибок поровну в обоих', () => {
    const m = busyMorning()
    const access = textOf(m, '/var/log/nginx/access.log').trim().split('\n')
    const program = m.journal.filter((line) => line.unit === 'shop-api.service')
    for (const lines of [access, program]) {
      expect(lines.length).toBeGreaterThanOrEqual(200)
      expect(lines.length).toBeLessThanOrEqual(400)
    }
    expect(access.filter((line) => line.split(' ')[8] === '500')).toHaveLength(FAILED_COUNT)
    expect(program.filter(({ text }) => text.startsWith('ValueError'))).toHaveLength(FAILED_COUNT)
    expect(access.filter((line) => / 500 /.test(line))).toHaveLength(FAILED_COUNT)
  })
})
