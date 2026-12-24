import { describe, expect, it } from 'vitest'
import { SYMPTOMS } from '../data/symptoms'
import { findCommands } from './commands'
import { diagnose } from './diagnose'
import { lineOf, marks, words } from './line'
import { otherLayout } from './search'

const commands = (query: string, program: Parameters<typeof findCommands>[1] = 'all') => findCommands(query, program).items.map((card) => card.id)
const errors = (query: string) => diagnose(SYMPTOMS, query).items.map((item) => item.id)

describe('поиск команд', () => {
  it.each([
    ['диск', 'disk-who'],
    ['кто занял диск', 'disk-who'],
    ['сколько места', 'disk-left'],
    ['порт занят', 'port-who'],
    ['кто слушает порт', 'port-who'],
    ['как посмотреть логи контейнера', 'docker-logs'],
    ['почему контейнер упал', 'docker-why'],
    ['служба не стартует', 'unit-why'],
    ['откат', 'roll-back'],
    ['откатить выкатку', 'roll-back'],
    ['отменить коммит', 'git-soft'],
    ['внутри контейнера', 'docker-inside'],
    ['зайти в контейнер', 'docker-inside'],
    ['память', 'mem-who'],
    ['сертификат', 'site-cert'],
    ['docker logs', 'docker-logs'],
    ['df -h', 'disk-left'],
    ['journalctl -u', 'unit-why'],
    ['git revert', 'git-revert'],
    ['terraform plan', 'tf-apply'],
  ])('«%s» ставит первым нужное дело', (query, id) => {
    expect(commands(query)[0]).toBe(id)
  })

  it.each([
    ['137', ['mem-oom', 'docker-why']],
    ['откат', ['roll-back', 'git-revert', 'compose-one']],
    ['бэкап', ['compose-dump']],
    ['перезагрузки', ['unit-enable', 'unit-failed']],
  ])('«%s» находит всё, что к этому относится', (query, ids) => {
    expect(commands(query)).toEqual(expect.arrayContaining(ids))
  })

  it('вопрос человеческими словами не тащит за собой чужое', () => {
    expect(commands('почему служба не стартует')).not.toContain('disk-logs')
    expect(commands('почему')).not.toEqual([])
  })

  it('фильтр по программе сужает, а пустой запрос показывает всё', () => {
    expect(commands('диск', 'docker')).toEqual(['docker-space'])
    expect(commands('')).toHaveLength(70)
    expect(commands('кофеварка')).toEqual([])
  })

  it('понимает слово, набранное в чужой раскладке', () => {
    expect(otherLayout('lbcr')).toBe('диск')
    expect(findCommands('lbcr', 'all')).toMatchObject({ swapped: 'диск' })
    expect(commands('ва -р')[0]).toBe('disk-left')
    expect(findCommands('диск', 'all').swapped).toBeUndefined()
  })
})

describe('узнать ошибку', () => {
  it.each(SYMPTOMS.map((item) => [item.id, item.screen.join('\n')]))('%s: свой же текст с экрана узнаёт первым', (id, text) => {
    expect(errors(text)[0]).toBe(id)
  })

  it.each([
    ['2026/12/24 10:15:02 [error] 1187#1187: *4210 connect() failed (111: Connection refused) while connecting to upstream, client: 203.0.113.25, server: shop.example', 'http-502'],
    ['2026/12/24 10:16:40 [error] 1187#1187: *4215 upstream timed out (110: Connection timed out) while reading response header from upstream, client: 203.0.113.25', 'http-504'],
    ['203.0.113.25 - - [24/Dec/2026:10:15:02 +0000] "GET /api/orders HTTP/1.1" 502 166 "-" "curl/8.5.0"', 'http-502'],
    ['[Thu Dec 24 09:14:07 2026] Memory cgroup out of memory: Killed process 4121 (gunicorn) total-vm:512204kB', 'oomkilled'],
    ['Error: Process completed with exit code 127.', 'ci-exit'],
    ['ERROR: failed to build: failed to solve: process "/bin/sh -c npm ci" did not complete successfully: exit code: 1', 'exit-1'],
    ['    State:  Terminated\n      Exit Code:    137', 'exit-137'],
    ['docker: Error response from daemon: pull access denied for shop-api, repository does not exist', 'imagepull'],
    ['psycopg.OperationalError: connection failed: FATAL:  sorry, too many clients already', 'too-many'],
    [' ! [rejected]        main -> main (fetch first)', 'nff'],
    ['git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.', 'publickey'],
  ])('чужая строка журнала: %s', (line, id) => {
    expect(errors(line)[0]).toBe(id)
  })

  it.each([
    ['порт занят', 'port-busy'],
    ['137', 'exit-137'],
    ['502', 'http-502'],
    ['permission denied', 'perm-denied'],
    ['место на диске кончилось', 'no-space'],
    ['push отклонён', 'nff'],
    ['образ не скачивается', 'imagepull'],
  ])('словами: «%s»', (query, id) => {
    expect(errors(query)[0]).toBe(id)
  })

  it('единица не находится внутри 137, а похожие права показаны все', () => {
    expect(errors('exit code 137')).not.toContain('exit-1')
    expect(errors('permission denied')).toEqual(expect.arrayContaining(['publickey', 'docker-sock']))
    expect(errors('тут нет ничего похожего')).toEqual([])
  })
})

describe('своё вместо примера', () => {
  it('подставляется везде, где стоит то же имя, а пустое поле возвращает пример', () => {
    const line = 'journalctl -u «служба=shop-api» | grep «служба=shop-api»'
    expect(lineOf(line)).toBe('journalctl -u shop-api | grep shop-api')
    expect(lineOf(line, { служба: ' nginx ' })).toBe('journalctl -u nginx | grep nginx')
    expect(lineOf(line, { служба: '' })).toContain('shop-api')
  })

  it('слово не отрывается от соседнего знака: порт остаётся при сайте', () => {
    expect(words('ssh -connect «домен=shop.example»:443 -v')).toEqual([['ssh'], ['-connect'], [{ name: 'домен', value: 'shop.example' }, ':443'], ['-v']])
  })

  it('в ответе обведено только нужное', () => {
    expect(marks('/dev/sda1 «96%» /')).toEqual([{ text: '/dev/sda1 ', on: false }, { text: '96%', on: true }, { text: ' /', on: false }])
  })
})
