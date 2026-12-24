import { PLAN } from '@/shared/net/plan'
import { choose, create, live, ok, onlyIfWrong, tick, tickAll, type, typeOwn } from '../engine/steps'
import type { QuestStage } from '../engine/types'
import { BRIDGE } from './shared'
import { cards, datapaths, guestKey, guestName, guestPoint, pointTrouble, ports, profiles, sayOrTooEarly, securities, VLAN } from './vlan-records'

/** Первая половина квеста 6: гостевая точка и наклейка на входе. В v6 и v7 это совсем разные окна. */

const PASSWORD_WHY = 'Гостям — свой пароль. Домашний останется в секрете, а этот можно менять хоть каждую неделю.'
const passwordText = `Не короче 8 символов и не такой, как дома. Возьми ${PLAN.guestPassword} или придумай свой.`
const ssidText = `Это имя гости увидят в списке сетей. Возьми ${PLAN.guestSsid} или придумай своё, лишь бы не такое, как дома.`
const POINT = { title: 'Вторая сеть на том же радио', why: 'Новое железо не нужно: одно радио умеет показывать сразу несколько сетей. Вторую называют виртуальной.' }

// ---------- v6: пароль, точка, порт ----------

export const v6Wifi: QuestStage[] = [
  {
    id: 'password',
    title: 'Пароль для гостей',
    why: PASSWORD_WHY,
    goal: (ctx) => profiles.good(ctx) !== undefined,
    mistake: sayOrTooEarly(profiles.trouble),
    steps: [
      create('win:wireless/security-profiles/btn:add', 'security-profile', profiles.trouble, {
        title: 'Создай ещё один профиль',
        text: 'Wireless, вкладка Security Profiles, синий плюс. Всё как в прошлом квесте, только для гостей.',
      }),
      type('security-profile', 'name', 'guest-wifi', { title: 'Name: guest-wifi', text: 'Рядом в списке лежит home-wifi. По имени сразу видно, где чей пароль.' }),
      choose('security-profile', 'mode', 'dynamic keys', { title: 'Mode: dynamic keys', text: 'Включает защиту. С none в гостевую сеть войдёт любой прохожий.' }),
      tickAll('security-profile', 'authTypes', ['WPA2 PSK'], { title: 'Authentication Types: только WPA2 PSK', text: 'Один общий пароль на всех гостей.' }),
      typeOwn('security-profile', 'wpa2Key', PLAN.guestPassword, { title: 'WPA2 Pre-Shared Key: пароль для гостей', text: passwordText }, guestKey),
      ok('security-profile', { title: 'Нажми OK', text: 'Ключ готов. Теперь нужна дверь, к которой он подходит.' }),
    ],
  },
  {
    id: 'point',
    ...POINT,
    goal: (ctx) => guestPoint(ctx) !== undefined,
    mistake: sayOrTooEarly(pointTrouble),
    steps: [
      create('win:wireless/wifi-interfaces/add:virtual', 'wlan', pointTrouble, { title: 'Плюс, потом Virtual', text: 'Вкладка WiFi Interfaces. У синего плюса здесь есть список, в нём нужен пункт Virtual.' }),
      type('wlan', 'name', 'wlan-guest', { title: 'Name: wlan-guest', text: 'Имя для роутера: по нему ты найдёшь эту точку в мосту. Гости увидят другое, SSID.' }),
      onlyIfWrong(choose('wlan', 'mode', 'ap bridge', { title: 'Mode: ap bridge', text: 'Точка доступа: к ней подключаются.' })),
      typeOwn('wlan', 'ssid', PLAN.guestSsid, { title: 'SSID: имя для гостей', text: ssidText }, guestName),
      choose('wlan', 'masterId', 'wlan1', {
        title: 'Master Interface: wlan1',
        text: 'На каком радио живёт точка. Канал и ширину она берёт у него, поэтому своих полей Band и Frequency у неё нет.',
        tip: 'Точка на выключенном радио молчит. Второе, wlan2, у нас выключено.',
      }),
      live((ctx) => profiles.good(ctx)?.id, (id) => choose('wlan', 'securityProfileId', id, {
        title: 'Security Profile: guest-wifi',
        text: 'Закрываем гостевую сеть её собственным паролем.',
        tip: 'Забудешь — останется default, и сеть будет без пароля.',
      })),
      onlyIfWrong(choose('wlan', 'vlanMode', 'no tag', { title: 'VLAN Mode: no tag', text: 'Наклейку поклеит мост. Двух на одной посылке быть не должно.' })),
      ok('wlan', {
        title: 'Нажми OK',
        text: 'Гости уже видят вторую сеть. Но точка пока сама по себе: в мост её ещё не включили.',
        tip: 'VLAN Mode мы не трогали, там no tag. Значит, сама точка наклейку не клеит, это сделает мост. Клеить должен кто-то один.',
      }),
    ],
  },
  {
    id: 'port',
    title: 'PVID: наклейка на входе',
    why: 'Телефон гостя про VLAN ничего не знает и шлёт посылки без наклейки. Мост поклеит её сам, как только посылка войдёт в порт.',
    goal: (ctx) => ports.good(ctx) !== undefined,
    mistake: sayOrTooEarly(ports.trouble),
    steps: [
      create('win:bridge/ports/btn:add', 'bridge-port', ports.trouble, { title: 'Добавь гостевую точку в мост', text: 'Bridge, вкладка Ports, синий плюс. Мост тот же, что и для дома: отдельный не нужен.' }),
      live((ctx) => guestPoint(ctx)?.id, (id) => choose('bridge-port', 'ifaceId', id, { title: 'Interface: wlan-guest', text: 'Дверь, через которую приходят гости.' })),
      onlyIfWrong(choose('bridge-port', 'bridgeId', BRIDGE, { title: `Bridge: ${PLAN.bridgeName}`, text: 'Мост у нас один.' })),
      type('bridge-port', 'pvid', VLAN, {
        title: `PVID: ${VLAN}`,
        text: `PVID — какую наклейку поклеить тому, кто пришёл без неё. Всё, что отправит гость, станет посылкой с номером ${VLAN}.`,
        tip: 'Забудешь — останется 1, как у домашних портов, и гости окажутся в одной сети с камерой.',
      }),
      onlyIfWrong(choose('bridge-port', 'frameTypes', 'admit all', { title: 'Frame Types: admit all', text: 'Телефоны шлют посылки без наклейки, порт обязан их принимать.' }, (now) => now !== 'admit only VLAN tagged')),
      ok('bridge-port', { title: 'Нажми OK', text: 'Наклейка назначена. Клеить её мост начнёт в самом конце, когда включим VLAN Filtering.' }),
    ],
  },
]

// ---------- v7: пароль, Datapath, карточка, точка ----------

export const v7Wifi: QuestStage[] = [
  {
    id: 'password',
    title: 'Пароль для гостей',
    why: PASSWORD_WHY,
    goal: (ctx) => securities.good(ctx) !== undefined,
    mistake: sayOrTooEarly(securities.trouble),
    steps: [
      create('win:wifi/security/btn:add', 'wifi-security', securities.trouble, { title: 'Создай ещё один профиль Security', text: 'WiFi, вкладка Security, синий плюс. Всё как в прошлом квесте, только для гостей.' }),
      type('wifi-security', 'name', 'guest-sec', { title: 'Name: guest-sec', text: 'Рядом в списке лежит home-sec. По имени сразу видно, где чей пароль.' }),
      tickAll('wifi-security', 'authTypes', ['WPA2 PSK', 'WPA3 PSK'], { title: 'Authentication Types: WPA2 PSK и WPA3 PSK', text: 'Телефоны у гостей разные: новые войдут по WPA3, старые — по WPA2.' }),
      typeOwn('wifi-security', 'passphrase', PLAN.guestPassword, { title: 'Passphrase: пароль для гостей', text: passwordText }, guestKey),
      ok('wifi-security', { title: 'Нажми OK', text: 'Ключ готов. Теперь нужна дверь, к которой он подходит.' }),
    ],
  },
  {
    id: 'datapath',
    title: 'Datapath: наклейка на входе',
    why: 'Телефон гостя про VLAN ничего не знает и шлёт посылки без наклейки. В v7 её клеит сама точка Wi-Fi, а номер берёт из Datapath.',
    goal: (ctx) => datapaths.good(ctx) !== undefined,
    mistake: sayOrTooEarly(datapaths.trouble),
    steps: [
      create('win:wifi/datapath/btn:add', 'wifi-datapath', datapaths.trouble, { title: 'Создай Datapath для гостей', text: 'Вкладка Datapath, синий плюс. Домашний dp-home не подойдёт: в нём номера VLAN нет.' }),
      type('wifi-datapath', 'name', 'dp-guest', { title: 'Name: dp-guest', text: 'Дома — dp-home, у гостей — dp-guest.' }),
      choose('wifi-datapath', 'bridgeId', BRIDGE, { title: `Bridge: ${PLAN.bridgeName}`, text: 'Мост тот же, что и для дома. Сети разделит номер на наклейке.' }),
      type('wifi-datapath', 'vlanId', VLAN, {
        title: `VLAN ID: ${VLAN}`,
        text: `Номер наклейки. Всё, что отправит гость, станет посылкой с номером ${VLAN}.`,
        tip: `Так умеют модели с Wi-Fi 6, пакет wifi-qcom. С пакетом wifi-qcom-ac, например на hAP ac2, поле оставляют пустым, а ${VLAN} пишут в PVID порта: Bridge > Ports, вкладка VLAN.`,
      }),
      tick('wifi-datapath', 'clientIsolation', true, { title: 'Поставь Client Isolation', text: 'Гости не увидят телефоны и ноутбуки друг друга. Дома такая галочка мешала бы, а здесь в самый раз.' }),
      ok('wifi-datapath', { title: 'Нажми OK', text: 'Наклейка готова. Осталось сказать, какая точка будет её клеить.' }),
    ],
  },
  {
    id: 'card',
    title: 'Configuration: карточка гостевой сети',
    why: 'Снова общая карточка, только короче: канал гостевая сеть возьмёт у своего радио.',
    goal: (ctx) => cards.good(ctx) !== undefined,
    mistake: sayOrTooEarly(cards.trouble),
    steps: [
      create('win:wifi/configuration/btn:add', 'wifi-configuration', cards.trouble, { title: 'Создай профиль Configuration', text: 'Вкладка Configuration, синий плюс.' }),
      type('wifi-configuration', 'name', 'cfg-guest', { title: 'Name: cfg-guest', text: 'Название карточки. Имя сети для гостей вписывают ниже, в SSID.' }),
      choose('wifi-configuration', 'mode', 'ap', { title: 'Mode: ap', text: 'Точка доступа: к ней подключаются.' }),
      typeOwn('wifi-configuration', 'ssid', PLAN.guestSsid, { title: 'SSID: имя для гостей', text: ssidText }, guestName),
      live((ctx) => securities.good(ctx)?.id, (id) => choose('wifi-configuration', 'securityId', id, { title: 'Security: guest-sec', text: 'Пароль гостей. Не перепутай с home-sec: он в том же списке.' })),
      live((ctx) => datapaths.good(ctx)?.id, (id) => choose('wifi-configuration', 'datapathId', id, {
        title: 'Datapath: dp-guest',
        text: 'Отсюда точка узнает номер наклейки.',
        tip: 'Выберешь dp-home — и гости попадут прямо в домашнюю сеть.',
      })),
      ok('wifi-configuration', { title: 'Нажми OK', text: 'Карточка собрана. Осталось отдать её точке.' }),
    ],
  },
  {
    id: 'point',
    ...POINT,
    goal: (ctx) => guestPoint(ctx) !== undefined,
    mistake: sayOrTooEarly(pointTrouble),
    steps: [
      create('win:wifi/wifi/btn:add', 'wifi-interface', pointTrouble, { title: 'Создай виртуальную точку', text: 'Вкладка WiFi, синий плюс. Второе радио в роутер так не добавишь, поэтому новая запись здесь — всегда ещё одна сеть.' }),
      type('wifi-interface', 'name', 'wifi-guest', { title: 'Name: wifi-guest', text: 'Имя для роутера. Гости увидят другое, SSID из карточки.' }),
      choose('wifi-interface', 'masterId', 'wifi1', {
        title: 'Master Interface: wifi1',
        text: 'На каком радио живёт точка. Канал и ширину она берёт у него.',
        tip: 'Точка на выключенном радио молчит. Второе, wifi2, у нас выключено.',
      }),
      live((ctx) => cards.good(ctx)?.id, (id) => choose('wifi-interface', 'configurationId', id, { title: 'Configuration: cfg-guest', text: 'Одно поле — и точка знает имя, пароль и номер наклейки.' })),
      ok('wifi-interface', { title: 'Нажми OK', text: 'Гости уже видят вторую сеть. В мост она встала сама, как и домашняя: так велел Datapath.' }),
    ],
  },
]
