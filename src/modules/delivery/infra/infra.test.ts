import { describe, expect, it } from 'vitest'
import { BLOCKS, fileOf, FIRST_CODE, linesOf, type Code } from './code'
import { changesOf, countOf, errorOf, planLines } from './plan'
import { resourcesOf } from './resources'
import { adopt, apply, colleague, inCloud, isBuilt, serversIn, settle, start, type Bench } from './stand'
import { doneAdvice, planAdvice } from './texts'

const with_ = (bench: Bench, patch: Partial<Code>): Bench => ({ ...bench, code: { ...bench.code, ...patch } })
const turn = (code: Code, on: Partial<Code['on']>): Code => ({ ...code, on: { ...code.on, ...on } })
const changes = (bench: Bench) => changesOf(bench.code, bench.state, bench.cloud)
const plan = (bench: Bench) => planLines(bench.code, bench.state, changes(bench)).map((line) => line.text)
const done = (bench: Bench) => apply(bench).next
/** Сеть, два сервера, база и бакет уже стоят. */
const built = done({ ...start(), code: { ...turn(FIRST_CODE, { db: true, bucket: true }), count: 2 } })

describe('текст main.tf', () => {
  it('у каждого ресурса плана есть блок resource в файле', () => {
    const code = turn(FIRST_CODE, { db: true, bucket: true })
    const file = fileOf(code).join('\n')
    for (const { address, type } of resourcesOf(code)) expect(file, address).toContain(`resource "${type}" "${address.split('.')[1]!.replace(/\[.*/, '')}" {`)
    expect(file.match(/^resource /gm)).toHaveLength(new Set(resourcesOf(code).map(({ address }) => address.replace(/\[.*/, ''))).size)
  })

  it('скобки закрыты, а выбранное стоит на своих местах', () => {
    const file = fileOf({ ...turn(FIRST_CODE, { db: true, bucket: true }), count: 2, port: '80' }).join('\n')
    expect(file.split('{').length).toBe(file.split('}').length)
    expect(file).toContain('count                  = 2')
    expect(file).toContain('instance_type          = "t3.micro"')
    expect(file.match(/_port {9,11}= 80/g)).toHaveLength(2)
    expect(BLOCKS.flatMap((block) => linesOf(block.id)).every((line) => !line.text.includes('·'))).toBe(true)
  })
})

describe('plan и apply', () => {
  it('план ничего не строит, apply строит ровно то, что в плане', () => {
    const bench = { ...start(), code: { ...turn(FIRST_CODE, { db: true }), count: 2 } }
    expect(plan(bench).at(-1)).toBe('Plan: 16 to add, 0 to change, 0 to destroy.')
    expect(isBuilt(bench.cloud)).toBe(false)
    const { steps, next, end } = apply(bench)
    expect(end.at(-1)!.text).toBe('Apply complete! Resources: 16 added, 0 changed, 0 destroyed.')
    expect(isBuilt(next.cloud)).toBe(true)
    expect(next.state).toEqual(next.cloud)
    // Сеть раньше серверов, хотя порядок блоков в файле ничего не решает.
    const log = steps.flatMap((step) => step.lines).map((line) => line.text)
    expect(log.findIndex((line) => line.startsWith('aws_vpc.main: Creation complete'))).toBeLessThan(log.findIndex((line) => line.startsWith('aws_instance.shop[0]: Creating')))
  })

  it('второй раз делать нечего', () => {
    expect(changes(built)).toEqual([])
    expect(plan(built)).toContain('No changes. Your infrastructure matches the configuration.')
    expect(apply(built).end.at(-1)!.text).toContain('0 added, 0 changed, 0 destroyed')
  })

  it('размер и порт меняются на месте, номер сервера остаётся', () => {
    const bench = with_(built, { size: 't3.small' })
    expect(countOf(changes(bench))).toEqual({ add: 0, change: 2, destroy: 0 })
    expect(plan(bench)).toContain('      ~ instance_type = "t3.micro" -> "t3.small"')
    expect(done(bench).cloud.map((thing) => thing.id).sort()).toEqual(built.cloud.map((thing) => thing.id).sort())
  })

  it('меньше серверов: лишний удаляют и называют причину', () => {
    const text = plan(with_(built, { count: 1 }))
    expect(text).toContain('  # aws_instance.shop[1] will be destroyed')
    expect(text).toContain('  # (because index [1] is out of range for count)')
    expect(serversIn(done(with_(built, { count: 1 })).cloud)).toBe(1)
  })

  it('выключенный блок уходит и из облака', () => {
    const bench = { ...built, code: turn(built.code, { bucket: false }) }
    expect(plan(bench)).toContain('  # (because aws_s3_bucket.media is not in configuration)')
    expect(plan(bench).at(-1)).toBe('Plan: 0 to add, 0 to change, 1 to destroy.')
  })

  it('ссылка на выключенный блок: ошибка с верной строкой файла', () => {
    const code = turn(FIRST_CODE, { net: false, door: false })
    const error = errorOf(code)!.map((line) => line.text)
    expect(error[0]).toBe('Error: Reference to undeclared resource')
    const [, row] = /line (\d+), in resource "aws_instance" "shop"/.exec(error[2]!)!
    expect(fileOf(code)[Number(row) - 1]).toContain('subnet_id              = aws_subnet.public.id')
    expect(error.at(-1)).toBe('A managed resource "aws_subnet" "public" has not been declared in the root module.')
    expect(errorOf(FIRST_CODE)).toBeNull()
  })
})

describe('опасная правка базы', () => {
  it.each([{ dbName: 'store' }, { dbZone: 'eu-central-1b' }])('%o: пересоздание, предупреждение и пустая база', (patch) => {
    const bench = with_(built, patch)
    const text = plan(bench)
    expect(text).toContain('  # aws_db_instance.shop must be replaced')
    expect(text.filter((line) => line.endsWith('# forces replacement'))).toHaveLength(1)
    expect(text.at(-1)).toBe('Plan: 1 to add, 0 to change, 1 to destroy.')
    expect(planAdvice(bench, changes(bench), false)).toMatchObject({ tone: 'warn', text: expect.stringContaining('2048 заказов') })
    const after = done(bench)
    expect([built.orders, after.orders]).toEqual([2048, 0])
    expect(doneAdvice(bench, after, changes(bench)).text).toContain('2048 заказов больше нет')
  })
})

describe('коллега поправил руками', () => {
  const drifted = colleague(built)

  it('код и файл состояния молчат, а план показывает разницу: слева облако, справа код', () => {
    expect([drifted.code, drifted.state]).toEqual([built.code, built.state])
    expect(plan(drifted)).toContain('      ~ instance_type = "t3.small" -> "t3.micro"')
    expect(planAdvice(drifted, changes(drifted), false).choice).toBe(true)
    // Пока не решили, кто прав, расхождение остаётся.
    expect(settle(drifted).closed).toBe(false)
  })

  it('путь первый: apply возвращает облако к коду', () => {
    const after = done(drifted)
    expect(inCloud(after.cloud, 'size')).toBe('t3.micro')
    expect([after.drift, after.closed]).toEqual([null, true])
  })

  it('путь второй: правка в коде, план пустой, облако не тронуто', () => {
    const fixed = adopt(drifted)
    expect(fixed.code.size).toBe('t3.small')
    expect(changes(fixed)).toEqual([])
    expect(settle(fixed)).toMatchObject({ drift: null, closed: true, cloud: drifted.cloud })
  })

  it('в следующий раз меняет порт, и это видно покупателям', () => {
    const again = colleague(done(drifted))
    expect(again.drift).toBe('port')
    expect(inCloud(again.cloud, 'port')).toBe('8080')
    expect(plan(again)).toContain('      ~ from_port = 8080 -> 443')
    expect(planAdvice(again, changes(again), false).text).toContain('прав код')
  })

  it('в пустом облаке править нечего', () => {
    expect(colleague(start())).toEqual(start())
  })
})
