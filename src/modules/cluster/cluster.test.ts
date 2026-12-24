import { describe, expect, it } from 'vitest'
import { deletePod, emptyCluster, scale, setNode, shopCluster, tick, visitKube } from '@/core/cluster'
import { testWorks } from '@/shared/bench/works.test-helper'
import { useCluster } from './bench'
import { passTime } from './clock'
import { run } from './hands'
import { balanceOf, cardPlace, commandsFor, explainPod, mainDeployment, podsOf, statusOf, toneOf } from './look'
import { addSlice, ask, badShare, sumOf, wholeMinute } from './requests'
import { api, emptyLaptop, kube, shopLaptop } from './stage'

testWorks(useCluster.config)

const SECOND = 1000
const MINUTE = 60 * SECOND
const shop = shopCluster()
const copies = podsOf(shop, 'api')

describe('чтение кластера', () => {
  it('у здорового магазина просьба и действительность сходятся', () => {
    expect(balanceOf(shop, mainDeployment(shop)!)).toEqual({ want: 3, tag: '1.4.2', ready: 3, versions: [{ tag: '1.4.2', count: 3 }], even: true })
    expect(copies.map((pod) => [statusOf(pod), toneOf(pod, shop)])).toEqual(Array(3).fill(['Running', 'ok']))
  })

  it('удалили копию: «Есть» отстаёт от «Хочу», потом догоняет', () => {
    const after = deletePod(shop, copies[0]!.name)
    expect(balanceOf(after, mainDeployment(after)!)).toMatchObject({ want: 3, ready: 2, even: false })
    expect(statusOf(after.pods.find((pod) => pod.name === copies[0]!.name)!)).toBe('Terminating')
    const later = tick(after, 20 * SECOND)
    expect(balanceOf(later, mainDeployment(later)!)).toMatchObject({ ready: 3, even: true })
  })

  it('о поде на погасшем сервере говорит правду: сначала кластер не знает, потом ждёт, потом есть замена', () => {
    const victim = copies.find((pod) => pod.node === 'shop-3')!
    const dark = setNode(shop, 'shop-3', false)
    const look = (ms: number) => {
      const now = tick(dark, ms)
      const pod = now.pods.find((item) => item.name === victim.name)!
      expect(toneOf(pod, now)).toBe('bad')
      return explainPod(pod, now)
    }
    expect(look(10 * SECOND)).toContain('ещё не заметил')
    expect(look(2 * MINUTE)).toContain('минут через пять')
    expect(look(7 * MINUTE)).toContain('Замена уже есть')
  })

  it('каждое состояние объяснено, а команда ведёт туда, где причина', () => {
    const crowded = tick(scale(shop, 'api', 40), 30 * SECOND)
    const homeless = crowded.pods.filter((pod) => pod.node === null)
    if (homeless.length > 0) expect(explainPod(homeless[0]!, crowded)).toContain('свободно')
    const calm = copies[0]!
    expect(commandsFor(calm, shop)[0].line).toBe(`kubectl logs ${calm.name}`)
    expect(commandsFor({ ...calm, running: false, ready: false, waiting: 'CrashLoopBackOff', restarts: 4, last: { code: 1, reason: 'Error', at: 0, message: '' } }, shop)[0].line).toBe(`kubectl logs ${calm.name} --previous`)
    expect(commandsFor({ ...calm, running: false, ready: false, waiting: 'CrashLoopBackOff', restarts: 4, last: { code: 137, reason: 'OOMKilled', at: 0, message: '' } }, shop)[0].kind).toBe('describe')
    expect(commandsFor({ ...calm, running: false, ready: false, waiting: 'ImagePullBackOff' }, shop)[0].kind).toBe('describe')
    expect(commandsFor(calm, setNode(shop, calm.node!, false))[0].kind).toBe('describe')
  })
})

it('карточка пода не выходит за края картинки ни на широком экране, ни на телефоне', () => {
  expect(cardPlace({ left: 12, top: 400, width: 921 }, { left: 640, bottom: 560 })).toEqual({ left: 533, top: 164 })
  expect(cardPlace({ left: 12, top: 400, width: 366 }, { left: 20, bottom: 560 })).toEqual({ left: 8, top: 164 })
})

describe('покупатели', () => {
  it('запросы подряд достаются всем копиям, ошибок нет', () => {
    expect(new Set(Array.from({ length: 30 }, (_, turn) => ask(shop, turn).pod)).size).toBe(3)
    expect(badShare(shop)).toBe(0)
    expect(sumOf(wholeMinute(shop))).toEqual({ total: shop.load * 60, bad: 0 })
  })

  it('сервер погас: ошибается примерно треть, а через минуту после замеченного всё забыто', () => {
    const dark = setNode(shop, 'shop-3', false)
    expect(badShare(dark)).toBeGreaterThan(0.2)
    expect(badShare(dark)).toBeLessThan(0.5)
    let minute = wholeMinute(shop)
    let now = dark
    for (let second = 0; second < 40; second++) minute = addSlice(minute, (now = tick(now, SECOND)))
    expect(sumOf(minute).bad).toBeGreaterThan(300)
    expect(sumOf(minute).total).toBe(shop.load * 60)
    for (let second = 0; second < 80; second++) minute = addSlice(minute, (now = tick(now, SECOND)))
    expect(sumOf(minute).bad).toBe(0)
    // Промотали время командой: минута всё равно остаётся минутой.
    for (const ms of [45 * SECOND, 25 * SECOND, 10 * MINUTE, 7 * SECOND]) minute = addSlice(minute, (now = tick(now, ms)))
    expect(sumOf(minute).total).toBe(shop.load * 60)
  })

  it('в пустом кластере входа нет, и никто не доходит', () => {
    expect(visitKube(emptyCluster())).toMatchObject({ status: null, stop: 'ingress' })
    expect(badShare(emptyCluster())).toBe(1)
  })
})

describe('строка терминала', () => {
  it('ssh гасит сервер, etherwake будит, а кластер узнаёт об этом не сразу', () => {
    const off = run(shopLaptop(), 'ssh shop-2 sudo poweroff')
    expect(off.out).toContain('Connection to shop-2 closed by remote host.')
    expect(kube(off.state).nodes.find((node) => node.name === 'shop-2')).toMatchObject({ up: false, ready: true })
    expect(kube(run(off.state, 'sudo etherwake shop-2').state).nodes.every((node) => node.up)).toBe(true)
  })

  it('«покупатели» меняют нагрузку и честно называют себя тренажёром, когда не поняли', () => {
    expect(kube(run(shopLaptop(), 'покупатели 240').state).load).toBe(240)
    for (const line of ['покупатели', 'покупатели много', 'покупатели 9000']) expect(run(shopLaptop(), line)).toMatchObject({ code: 1, out: expect.stringMatching(/^тренажёр: /) })
  })
})

describe('время', () => {
  it('идёт вместе с кластером, а экран терминала не трогает', () => {
    useCluster.getState().enter('pwd')
    const { screen, state } = useCluster.getState()
    passTime(5 * SECOND)
    expect(useCluster.getState().screen).toBe(screen)
    expect(kube(useCluster.getState().state).now - kube(state).now).toBeGreaterThanOrEqual(5 * SECOND)
  })

  it('пустой стенд ничего не просит', () => {
    expect(api(emptyLaptop())).toBeUndefined()
    expect(mainDeployment(emptyCluster())).toBeUndefined()
  })
})
