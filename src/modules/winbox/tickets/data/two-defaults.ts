import { addItem } from '@/core/router/edit'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

const HALVES = ['0.0.0.0/1', '128.0.0.0/1']

export const ticket: TicketDef = {
  id: 'two-defaults',
  base: 'vlan',
  breakIt: (config) =>
    HALVES.reduce((next, dstAddress, index) => addItem(next, 'routes', { id: `route:${index + 1}`, dstAddress, gateway: '203.0.113.99', distance: 1, checkGateway: '', disabled: false, comment: index === 0 ? 'turbo' : '' }), config),
  known: [
    'Интернета нет ни у кого: ни в офисе, ни у гостей.',
    'Адреса у компьютеров правильные, шлюз 192.168.88.1 отвечает.',
    'Провайдер видит, что роутер включён и адрес получил.',
    'Камера внутри офиса показывает, из дома не открывается.',
  ],
  solved: ['router-internet', 'laptop-internet', 'phone-internet', 'guest-internet', 'outside-camera'],
  keep: ['laptop-address', 'camera-address', 'guest-isolation'],
  careless: (config, version) =>
    leftOpen(config, version) ??
    (config.routes.some((route) => !route.disabled && HALVES.includes(route.dstAddress)) ? 'Маршруты «turbo» всё ещё важнее маршрута от провайдера. Сменит он шлюз — и офис снова встанет. Роутер получает дорогу сам, лишние строки в `IP > Routes` удали.' : null),
  hints: () => [
    'Не работает у всех сразу, а внутри офиса всё хорошо. Проверь с самого роутера: `Tools > Ping` сначала до провайдера 203.0.113.1, потом до 8.8.8.8.',
    'Провайдер отвечает, а дальше тишина. Дорогу роутер выбирает в `IP > Routes`. Чем уже сеть в `Dst. Address`, тем важнее строка.',
    '`IP > Routes`: две строки 0.0.0.0/1 и 128.0.0.0/1 вместе накрывают весь интернет и ведут на 203.0.113.99, где никого нет. Удали обе красным минусом.',
  ],
  debrief: {
    cause: 'Знакомый добавил два маршрута: на первую половину всех адресов и на вторую. Каждый из них уже, чем 0.0.0.0/0 от провайдера, а роутер всегда выбирает самую узкую подходящую сеть. `Distance` тут не помогает: её сравнивают только у одинаковых сетей. А по адресу 203.0.113.99 никто не живёт.',
    path: [
      '`Tools > Ping`: 203.0.113.1 отвечает, 8.8.8.8 нет. Кабель и провайдер живы, роутер идёт не туда.',
      '`Tools > Traceroute` до 8.8.8.8: пусто с первой же строки, хотя первым должен быть провайдер.',
      '`IP > Firewall > Connections`: у разговоров с сайтами буквы C и s, а S нет. Firewall их пропустил, ответа не было.',
      '`IP > Routes`: кроме строки с буквой D от провайдера есть две чужие.',
      '`IP > ARP`: у 203.0.113.99 пустой MAC. Спросили, никто не отозвался.',
    ],
    prevent: 'Перед чужими «улучшениями» снимай копию настроек: вернуть вчерашнее быстрее, чем угадывать. И спрашивай, что именно поменяли. Маршрут без комментария с объяснением — повод насторожиться.',
    lesson: 'route-table',
  },
}
