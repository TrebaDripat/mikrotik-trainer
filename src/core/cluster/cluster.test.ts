import { describe, expect, it } from 'vitest'
import { deletePod, emptyCluster, fromStreet, kubeLaptop, MANIFESTS, scale, setLoad, setNode, shopCluster, streetDoor, tick, visitKube, type Cluster, type Pod } from '.'
import { applyText } from './apply'
import { rolloutOf } from './controllers'
import { change } from './tick'
import { parseYaml, toYaml, type Yaml } from './yaml'

const SECOND = 1000
const MINUTE = 60 * SECOND
const API = 'registry.shop.example/api'

/** Отдать кластеру текст манифеста; ошибка в нём проваливает тест. */
const apply = (cluster: Cluster, text: string): Cluster =>
  change(cluster, (c) => {
    expect(applyText(c, text, 'test.yaml').err).toBe('')
  })
const file = (name: string, edit: (text: string) => string = (text) => text) => edit(MANIFESTS[name]!)
const withImage = (tag: string) => file('api.yaml', (text) => text.replace(`${API}:1.4.2`, `${API}:${tag}`))

const api = (c: Cluster): Pod[] => c.pods.filter((pod) => pod.name.startsWith('api-') && pod.deletedAt === null)
const ready = (c: Cluster) => api(c).filter((pod) => pod.ready)
const tags = (pods: Pod[]) => pods.map((pod) => pod.spec.image.split(':').at(-1)).sort()
const dep = (c: Cluster) => c.deployments.find((item) => item.name === 'api')!
const reasons = (c: Cluster, object: string) => c.events.filter((event) => event.object === object).map((event) => event.reason)
/** Много покупателей подряд: Service выбирает поды по очереди. */
const crowd = (c: Cluster, count = 60) => Array.from({ length: count }, (_, turn) => visitKube({ ...c, seq: c.seq + turn }))
const statuses = (c: Cluster) => [...new Set(crowd(c).map((visit) => visit.status))]

const shop = shopCluster()

describe('готовый магазин', () => {
  it('работает, копии api разложены по трём серверам, и отвечают все', () => {
    expect(ready(shop)).toHaveLength(3)
    expect(new Set(api(shop).map((pod) => pod.node)).size).toBe(3)
    expect(new Set(crowd(shop).map((visit) => visit.pod))).toEqual(new Set(api(shop).map((pod) => pod.name)))
    expect(statuses(shop)).toEqual([200])
    expect(visitKube(shop, '/')).toMatchObject({ status: 200, stop: null })
    expect(shop.events).toEqual([])
  })

  it('одинаков от запуска к запуску, переживает JSON и не меняется от чтения', () => {
    expect(shopCluster()).toEqual(shop)
    expect(JSON.parse(JSON.stringify(shop))).toEqual(shop)
    const before = JSON.stringify(shop)
    tick(shop, 10 * MINUTE)
    deletePod(shop, api(shop)[0]!.name)
    expect(JSON.stringify(shop)).toBe(before)
  })

  it('минута одним куском и шестьдесят раз по секунде дают одно и то же', () => {
    const start = apply(shop, withImage('1.5.1'))
    let slow = start
    for (let second = 0; second < 60; second++) slow = tick(slow, SECOND)
    expect(slow).toEqual(tick(start, MINUTE))
  })
})

describe('самолечение', () => {
  it('удалённую копию заменяет новая, с другим именем и адресом', () => {
    const victim = api(shop)[0]!
    const after = deletePod(shop, victim.name)
    expect(api(after)).toHaveLength(3)
    expect(ready(after)).toHaveLength(2)
    const later = tick(after, 15 * SECOND)
    expect(ready(later)).toHaveLength(3)
    expect(later.pods.some((pod) => pod.name === victim.name)).toBe(false)
    expect(api(later).some((pod) => pod.ip === victim.ip)).toBe(false)
  })

  it('число копий меняется в обе стороны', () => {
    const more = tick(scale(shop, 'api', 5), 20 * SECOND)
    expect(ready(more)).toHaveLength(5)
    const less = tick(scale(more, 'api', 1), 20 * SECOND)
    expect(less.pods.filter((pod) => pod.name.startsWith('api-'))).toHaveLength(1)
  })
})

describe('потеря сервера', () => {
  const victim = api(shop).at(-1)!
  const dark = setNode(shop, victim.node!, false)

  it('полминуты кластер ничего не знает, и часть покупателей остаётся без ответа', () => {
    const soon = tick(dark, 30 * SECOND)
    expect(soon.nodes.find((node) => node.name === victim.node)).toMatchObject({ up: false, ready: true })
    expect(new Set(statuses(soon))).toEqual(new Set([200, null]))
  })

  it('через 50 секунд узел NotReady и под убран из раздачи, замена приходит ещё через пять минут', () => {
    const noticed = tick(dark, MINUTE)
    expect(noticed.nodes.find((node) => node.name === victim.node)?.ready).toBe(false)
    expect(statuses(noticed)).toEqual([200])
    expect(ready(noticed)).toHaveLength(2)
    expect(api(noticed)).toHaveLength(3)

    const moved = tick(dark, 7 * MINUTE)
    expect(ready(moved)).toHaveLength(3)
    expect(ready(moved).every((pod) => pod.node !== victim.node)).toBe(true)
    // Подтвердить остановку некому: старый под висит в списке, пока сервер не вернётся.
    expect(moved.pods.find((pod) => pod.name === victim.name)?.deletedAt).not.toBeNull()
    const back = tick(setNode(moved, victim.node!, true), MINUTE)
    expect(back.nodes.every((node) => node.ready)).toBe(true)
    expect(back.pods.some((pod) => pod.name === victim.name)).toBe(false)
  })

  it('сервер быстро перезагрузился: контейнер поднялся заново на том же месте', () => {
    const back = tick(setNode(tick(dark, 10 * SECOND), victim.node!, true), MINUTE)
    expect(back.pods.find((pod) => pod.name === victim.name)).toMatchObject({ ready: true, restarts: 1, last: { code: 255 } })
  })

  it('без управляющего узла поды работают, но упавших никто не заменяет', () => {
    const headless = tick(setNode(shop, 'shop-1', false), 10 * MINUTE)
    expect(api(headless).filter((pod) => pod.node !== 'shop-1').every((pod) => pod.ready)).toBe(true)
    expect(api(headless)).toHaveLength(3)
    expect(new Set(statuses(headless))).toEqual(new Set([200, null]))
    expect(deletePod(headless, api(headless)[1]!.name)).toBe(headless)
  })
})

describe('выкатка', () => {
  it('идёт по одной копии, и ни один покупатель не видит ошибки', () => {
    let c = apply(shop, withImage('1.5.1'))
    const seen = new Set<number | null>()
    for (let second = 0; second < 60; second++) {
      c = tick(c, SECOND)
      for (const status of statuses(c)) seen.add(status)
      expect(ready(c).length).toBeGreaterThanOrEqual(3)
      expect(api(c).length).toBeLessThanOrEqual(4)
    }
    expect([...seen]).toEqual([200])
    expect(tags(ready(c))).toEqual(['1.5.1', '1.5.1', '1.5.1'])
    expect(rolloutOf(c, dep(c))).toMatchObject({ complete: true, stuck: false })
    expect(dep(c)).toMatchObject({ revision: 2, history: [{ revision: 1 }] })
  })

  it('битый образ: новый под застрял, старые живы, через десять минут выкатка признана застрявшей', () => {
    const c = tick(apply(shop, withImage('1.5.9')), 2 * MINUTE)
    expect(tags(ready(c))).toEqual(['1.4.2', '1.4.2', '1.4.2'])
    const [stuck] = api(c).filter((pod) => !pod.ready)
    expect(stuck?.waiting).toMatch(/^(ErrImagePull|ImagePullBackOff)$/)
    expect(c.events.find((event) => event.reason === 'Failed')?.message).toContain('1.5.9: not found')
    expect(statuses(c)).toEqual([200])
    expect(rolloutOf(c, dep(c))).toMatchObject({ complete: false, stuck: false, updated: 1 })
    expect(rolloutOf(tick(c, 10 * MINUTE), dep(c)).stuck).toBe(true)
  })

  it('откат возвращает прошлый ReplicaSet, а не создаёт новый', () => {
    const broken = tick(apply(shop, withImage('1.5.9')), MINUTE)
    const back = tick(
      change(broken, (c) => {
        dep(c).template = structuredClone(dep(c).history.at(-1)!.template)
      }),
      20 * SECOND,
    )
    expect(back.replicaSets.filter((set) => set.deployment === 'api')).toHaveLength(2)
    expect(dep(back)).toMatchObject({ revision: 3, history: [{ revision: 2 }] })
    expect(ready(back).map((pod) => pod.name).sort()).toEqual(ready(shop).map((pod) => pod.name).sort())
  })

  it('число копий подняли вместе с битым образом: прибавку получают рабочие поды', () => {
    const c = tick(apply(shop, withImage('1.5.9').replace('replicas: 3', 'replicas: 6')), 2 * MINUTE)
    expect(ready(c)).toHaveLength(6)
    expect(tags(ready(c))).toEqual(Array(6).fill('1.4.2'))
  })

  it('Recreate сначала гасит всё старое: покупатели видят простой', () => {
    const recreate = file('api.yaml', (text) => text.replace(/strategy:[\s\S]*?template:/, 'strategy:\n    type: Recreate\n  template:')).replace('1.4.2', '1.5.1')
    const c = tick(apply(shop, recreate), 3 * SECOND)
    expect(statuses(c)).toEqual([503])
    expect(tags(ready(tick(c, 30 * SECOND)))).toEqual(['1.5.1', '1.5.1', '1.5.1'])
  })

  it('1.5.0 без PAYMENT_URL падает по кругу с растущей паузой, настройка его лечит', () => {
    const c = tick(apply(emptyCluster(), withImage('1.5.0')), 5 * MINUTE)
    const [pod] = api(c)
    expect(pod).toMatchObject({ waiting: 'CrashLoopBackOff', last: { code: 1, reason: 'Error' } })
    expect(pod!.restarts).toBeGreaterThan(3)
    expect(pod!.previousLog.at(-1)).toBe("KeyError: 'PAYMENT_URL'")
    const fixed = apply(apply(c, file('config.yaml', (text) => text.replace('\ndata:\n', '\ndata:\n  PAYMENT_URL: https://pay.example\n'))), withImage('1.5.0').replace('memory: 128Mi', 'memory: 129Mi'))
    expect(ready(tick(fixed, MINUTE))).toHaveLength(3)
  })

  it('1.5.2 выглядит здоровой, а каждый третий ответ - ошибка', () => {
    const c = tick(apply(shop, withImage('1.5.2')), MINUTE)
    expect(ready(c)).toHaveLength(3)
    const bad = crowd(c, 90).filter((visit) => visit.status === 500).length
    expect(bad).toBeGreaterThanOrEqual(28)
    expect(bad).toBeLessThanOrEqual(32)
  })
})

describe('настройки и пробы', () => {
  it('нет ConfigMap - под ждёт её и запускается сам, когда она появилась', () => {
    const c = tick(apply({ ...emptyCluster(), configMaps: [] }, file('api.yaml')), 30 * SECOND)
    expect(api(c).map((pod) => pod.waiting)).toEqual(Array(3).fill('CreateContainerConfigError'))
    expect(c.events.find((event) => event.reason === 'Failed')?.message).toBe('Error: configmap "api-config" not found')
    expect(ready(tick(apply(c, file('config.yaml')), 30 * SECOND))).toHaveLength(3)
  })

  it('проба готовности не туда: поды Running, но покупателей к ним не пускают', () => {
    const start = ['service.yaml', 'ingress.yaml'].reduce((c, name) => apply(c, file(name)), emptyCluster())
    const c = tick(apply(start, file('api.yaml', (text) => text.replace('port: 8080\n            period', 'port: 80\n            period'))), 2 * MINUTE)
    expect(api(c).every((pod) => pod.running && !pod.ready && pod.restarts === 0)).toBe(true)
    expect(visitKube(c)).toMatchObject({ status: 503, stop: 'service' })
    expect(c.events.find((event) => event.reason === 'Unhealthy')?.message).toMatch(/^Readiness probe failed: Get "http:\/\/10\.244\.\d+\.\d+:80\/readyz": dial tcp .*: connect: connection refused$/)
  })

  it('проба живости не туда: контейнер перезапускают снова и снова', () => {
    const c = tick(apply(emptyCluster(), file('api.yaml', (text) => `${text}          livenessProbe:\n            httpGet:\n              path: /alive\n              port: 8080\n`)), 3 * MINUTE)
    const [pod] = api(c)
    expect(pod!.restarts).toBeGreaterThan(1)
    expect(reasons(c, `pod/${pod!.name}`)).toContain('Killing')
    expect(c.events.some((event) => event.message === 'Liveness probe failed: HTTP probe failed with statuscode: 404')).toBe(true)
  })

  it('опечатка в selector: Service молчит, покупатель видит 503', () => {
    const c = apply(shop, file('service.yaml', (text) => text.replace('app: api', 'app: apl')))
    expect(ready(c)).toHaveLength(3)
    expect(visitKube(c)).toMatchObject({ status: 503, stop: 'service', pod: null })
    expect(statuses(apply(c, file('service.yaml')))).toEqual([200])
  })

  it('покупатель с улицы: ответ программы, а когда до неё не дошло, ответ входа', () => {
    const ask = (cluster: Cluster, path: string) => fromStreet(kubeLaptop({ cluster }), { path, method: 'GET' })
    expect(ask(shop, '/api/version')).toMatchObject({ status: 200, body: '{"version":"1.4.2"}', type: 'application/json' })
    expect(ask(apply(shop, file('service.yaml', (text) => text.replace('app: api', 'app: apl'))), '/api/version')).toMatchObject({ status: 503, body: 'no available server\n' })
    expect(ask(emptyCluster(), '/')).toMatchObject({ status: null, failure: 'refused' })
    expect([streetDoor(kubeLaptop({ cluster: shop }), 443), streetDoor(kubeLaptop({ cluster: shop }), 8080), streetDoor(kubeLaptop({ cluster: emptyCluster() }), 80)]).toEqual(['open', 'refused', 'refused'])
  })

  it('неверный targetPort: поды найдены, а в ответ 502', () => {
    const c = apply(shop, file('service.yaml', (text) => text.replace('targetPort: 8080', 'targetPort: 8000')))
    expect(visitKube(c)).toMatchObject({ status: 502, stop: 'pod' })
  })
})

describe('место и память', () => {
  it('просят больше, чем есть: Pending и точный ответ планировщика', () => {
    const c = tick(apply(emptyCluster(), file('api.yaml', (text) => text.replace('cpu: 100m', 'cpu: 1500m').replace('replicas: 3', 'replicas: 4'))), MINUTE)
    expect(ready(c)).toHaveLength(3)
    const [homeless] = api(c).filter((pod) => pod.node === null)
    expect(homeless).toMatchObject({ phase: 'Pending', waiting: null })
    expect(c.events.find((event) => event.reason === 'FailedScheduling')?.message).toBe('0/3 nodes are available: 3 Insufficient cpu. no new claims to deallocate, preemption: 0/3 nodes are available: 3 No preemption victims found for incoming pod.')
    // Освободилось место - под встал сам.
    expect(ready(tick(scale(c, 'api', 3), 20 * SECOND))).toHaveLength(3)
  })

  it('под не влезет даже в пустой узел, а закрытый узел назван отдельно', () => {
    const closed = { ...emptyCluster(), nodes: emptyCluster().nodes.map((node) => ({ ...node, cordoned: node.name === 'shop-2' })) }
    const c = apply(closed, file('api.yaml', (text) => text.replace('cpu: 100m', 'cpu: 3')))
    expect(c.events.find((event) => event.reason === 'FailedScheduling')?.message).toBe('0/3 nodes are available: 1 node(s) were unschedulable, 2 Insufficient cpu. no new claims to deallocate, preemption: 0/3 nodes are available: 3 Preemption is not helpful for scheduling.')
  })

  it('предел памяти мал: минут через пять ядро убивает программу с кодом 137', () => {
    const start = tick(apply(shop, file('api.yaml', (text) => text.replace('memory: 256Mi', 'memory: 128Mi'))), MINUTE)
    expect(ready(start)).toHaveLength(3)
    expect(api(tick(start, 2 * MINUTE)).every((pod) => pod.restarts === 0)).toBe(true)
    const c = tick(start, 7 * MINUTE)
    expect(api(c).every((pod) => pod.last?.reason === 'OOMKilled' && pod.last.code === 137)).toBe(true)
    expect(api(tick(shop, 30 * MINUTE)).every((pod) => pod.restarts === 0)).toBe(true)
  })
})

describe('HPA', () => {
  it('в наплыв прибавляет копии до предела, а вниз идёт только после пяти тихих минут', () => {
    const calm = tick(apply(shop, file('hpa.yaml')), MINUTE)
    expect(dep(calm).replicas).toBe(3)
    expect(calm.hpas[0]!.measured).toBeLessThan(40)
    const rush = tick(setLoad(calm, 240), 2 * MINUTE)
    expect(ready(rush)).toHaveLength(6)
    expect(rush.events.some((event) => event.reason === 'SuccessfulRescale' && event.message === 'New size: 6; reason: cpu resource utilization (percentage of request) above target')).toBe(true)
    const quiet = setLoad(rush, 20)
    expect(dep(tick(quiet, 4 * MINUTE)).replicas).toBe(6)
    expect(dep(tick(quiet, 6 * MINUTE)).replicas).toBe(3)
  })

  it('без requests считать проценты не от чего', () => {
    const c = tick(apply(apply(emptyCluster(), file('api.yaml', (text) => text.replace(/ {12}requests:[\s\S]*?memory: 128Mi\n/, '').replace('memory: 256Mi', 'memory: 256Mi'))), file('hpa.yaml')), MINUTE)
    expect(c.hpas[0]!.measured).toBeNull()
    expect(c.events.find((event) => event.reason === 'FailedGetResourceMetric')?.message).toMatch(/^failed to get cpu utilization: missing request for cpu in container api of Pod api-/)
  })
})

describe('YAML', () => {
  it('понимает обе записи, списки, кавычки, примечания и несколько документов', () => {
    const text = 'a: 1 # раз\nb:\n- x: "1"\n  y: [80, \'443\']\n- {z: да, пусто: }\nc: |\n  строка # не примечание\n    вторая\nd: http://api:80/x\n---\n---\n- 1.5\n- yes\n- "yes"\n'
    expect(parseYaml(text)).toEqual([{ a: 1, b: [{ x: '1', y: [80, '443'] }, { z: 'да', пусто: null }], c: 'строка # не примечание\n  вторая\n', d: 'http://api:80/x' }, [1.5, true, 'yes']])
  })

  it('напечатанное читается обратно тем же самым', () => {
    const value: Yaml = { port: '5432', empty: '', on: 'yes', list: [{ a: 1, b: [] }, 'x: y', '- z'], text: 'раз\nдва\n', deep: { url: 'redis://cache:6379/0', none: null, no: false } }
    expect(parseYaml(toYaml(value))).toEqual([value])
    expect(toYaml({ b: [{ name: 'api', image: 'x' }], a: '5432' })).toBe('a: "5432"\nb:\n- image: x\n  name: api\n')
  })

  it('все манифесты магазина применяются, а повторно ничего не меняют', () => {
    const again = change(shop, (c) => {
      for (const name of ['api.yaml', 'service.yaml', 'web.yaml', 'ingress.yaml', 'config.yaml']) {
        const { out, err } = applyText(c, MANIFESTS[name]!, name)
        expect(err).toBe('')
        expect(out).not.toMatch(/created|configured/)
      }
    })
    expect(again).toEqual(shop)
  })
})
