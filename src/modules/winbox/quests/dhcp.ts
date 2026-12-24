import type { RosVersion } from '@/core/router/types'
import { inCidr, parseIp, parseRanges } from '@/shared/net/ip'
import { MAC, PLAN } from '@/shared/net/plan'
import { defineQuest, look, ok, openByRow, press, say, type, wizardChoose, wizardType } from '../engine/steps'
import type { Ctx, QuestDef, Snapshot } from '../engine/types'
import { BRIDGE, closeSetup, handout, nextPage, openSetup } from './shared'

const LEASES = 'win:dhcp-server/leases'

const lan = handout({ ifaceId: () => BRIDGE, network: PLAN.lanNetwork, gateway: PLAN.lanGateway, pool: PLAN.lanPool })

/** Постоянная запись камеры на вкладке Leases. */
const cameraLease = ({ config }: Ctx) => config.leases.find((lease) => lease.mac.toUpperCase() === MAC.camera)
const cameraRow = (s: Snapshot) => `${LEASES}/row:${cameraLease(s)?.id ?? ''}`

const fromPool = (address: string) => {
  const ip = parseIp(address) ?? 0
  return (parseRanges(PLAN.lanPool) ?? []).some(({ from, to }) => ip >= from && ip <= to)
}

function addressMistake(ctx: Ctx): string | null {
  const lease = cameraLease(ctx)
  // Адрес из пула остался от Make Static: это ещё не ошибка, а следующий шаг.
  if (!lease || lease.address === PLAN.cameraAddress || fromPool(lease.address)) return lease?.disabled ? 'Запись камеры выключена, строка серая. Выдели её и нажми синюю галочку.' : null
  if (!inCidr(lease.address, PLAN.lanNetwork)) return `За камерой закреплён ${lease.address}, а это чужая сеть: соседи её не увидят. Нужен ${PLAN.cameraAddress}.`
  return `За камерой закреплён ${lease.address}. Дальше по квестам мы ищем её по ${PLAN.cameraAddress}, поправь Address.`
}

export const dhcpQuest = (version: RosVersion): QuestDef =>
  defineQuest({
    id: 'dhcp',
    version,
    intro: 'Ноутбук и камера воткнуты в роутер, но адреса им никто не даёт. Ноутбук в такой беде берёт себе адрес вида 169.254.x.x, и толку от него нет. Включим DHCP-сервер: он раздаст адреса сам, а за камерой закрепим постоянный.',
    stages: [
      {
        id: 'setup',
        title: 'Мастер DHCP Setup',
        why: 'Мастер задаёт шесть коротких вопросов, ответы на них почти везде подставляет сам и в конце создаёт всё нужное.',
        goal: lan.ready,
        mistake: say(lan.trouble),
        steps: [
          openSetup(lan.trouble, {
            title: 'Нажми DHCP Setup',
            text: 'Дорога такая: IP, потом DHCP Server. Кнопка DHCP Setup стоит над списком на вкладке DHCP.',
            tip: 'Синий плюс создаёт только сам сервер. Пул и сеть пришлось бы добавлять руками в других местах.',
          }),
          wizardChoose('dhcp-setup', 'iface', BRIDGE, {
            title: `DHCP Server Interface: ${PLAN.bridgeName}`,
            text: `Где раздавать адреса. WinBox подставляет какой-нибудь интерфейс сам, здесь это ${PLAN.wanName}, кабель провайдера. А наши устройства живут на мосту.`,
            tip: 'Порт внутри моста, например ether2, не подойдёт: сервер на нём не запустится. Раздаёт всегда сам мост.',
          }),
          nextPage('iface', { title: 'Нажми Next', text: `Мастер посмотрит, какой адрес у ${PLAN.bridgeName}, и по нему подскажет ответы на следующих страницах.` }),
          nextPage('network', {
            title: 'Проверь сеть и нажми Next',
            text: `DHCP Address Space — сеть, из которой раздаём. Мастер взял ${PLAN.lanNetwork} из адреса моста, менять нечего.`,
            tip: 'Увидишь здесь 0.0.0.0/0 — значит, у интерфейса нет адреса. Вернись кнопкой Back и проверь, тот ли интерфейс выбран.',
          }),
          nextPage('gateway', {
            title: 'Проверь шлюз и нажми Next',
            text: `Шлюз — дверь из дома наружу. Отсюда каждое устройство узнает, кому отдавать всё, что идёт в интернет. Дверь у нас одна, сам роутер: ${PLAN.lanGateway}.`,
            tip: 'Опечатка в шлюзе коварная: адреса раздадутся, соседи будут видны, а интернета не будет ни у кого.',
          }),
          wizardType('dhcp-setup', 'pool', PLAN.lanPool, {
            title: `Addresses to Give Out: ${PLAN.lanPool}`,
            text: 'Мастер готов раздавать всё подряд, начиная с .2. Оставим начало свободным: оттуда дадим адреса камере, принтеру и всему, что нельзя терять.',
            tip: 'Пиши без пробелов: первый адрес, дефис, последний адрес.',
          }),
          nextPage('pool', { title: 'Нажми Next', text: 'Получилось 155 адресов для раздачи и 98 свободных для себя.' }),
          wizardType('dhcp-setup', 'dns', PLAN.lanGateway, {
            title: `DNS Servers: ${PLAN.lanGateway}`,
            text: 'DNS — справочная: по имени сайта говорит его адрес. Мастер подставил сервер провайдера. Впиши сам роутер: он спросит провайдера один раз, запомнит ответ и следующим ответит сразу.',
            tip: 'Роутер отвечает на такие вопросы только с галочкой Allow Remote Requests в IP > DNS. Её мы поставили в первом квесте.',
          }),
          nextPage('dns', { title: 'Нажми Next', text: 'Теперь вместе с адресом устройство получит и шлюз, и справочную.' }),
          nextPage('lease', {
            title: 'Проверь Lease Time и нажми Next',
            text: 'Аренда — как номер в гостинице: его дают на время. Живёшь дальше — продлеваешь, уехал — номер отдадут другому. Устройства продлевают срок сами.',
            tip: version === 'v6' ? 'Здесь десять минут. В свежих v7 мастер предлагает полчаса, 00:30:00.' : 'Здесь полчаса. В v6 мастер предлагал десять минут, 00:10:00.',
          }),
        ],
      },
      {
        id: 'leases',
        title: 'Кто получил адрес',
        why: 'Вкладка Leases — журнал: кому, какой адрес и на сколько. Сюда смотрят первым делом, когда устройство пропало из сети.',
        steps: [
          closeSetup({
            title: 'Закрой мастер кнопкой OK',
            text: 'Setup has completed successfully — готово. Появились три записи: сервер на вкладке DHCP, строка на вкладке Networks и пул в окне IP > Pool.',
          }),
          look('laptop', `${LEASES}/row:dynamic-lease:laptop`, {
            title: 'Найди ноутбук',
            text: `LAPTOP получил ${PLAN.laptopAddress}. Слово bound в колонке Status значит «выдан и работает».`,
            tip: 'Почему .254, а не .100? RouterOS обычно раздаёт пул с конца, поэтому первому достаётся последний адрес.',
          }),
          look('camera', `${LEASES}/row:dynamic-lease:camera`, {
            title: 'Найди камеру',
            text: 'IPCAM взяла следующий адрес с конца. Буква D слева — dynamic: запись временная. Завтра камера может получить другой адрес, и ты её потеряешь.',
          }),
        ],
      },
      {
        id: 'static',
        title: 'Закрепить адрес за камерой',
        why: 'Ноутбуку всё равно, какой у него адрес: он сам ходит к сайтам. А к камере ходим мы, поэтому адрес у неё должен быть один и тот же.',
        goal: (ctx) => cameraLease(ctx) !== undefined,
        mistake: (ctx) => (ctx.config.leases.length > 0 && !cameraLease(ctx) ? 'Закрепился не тот адрес: нужна строка IPCAM. Лишнюю запись можно удалить красным минусом.' : null),
        steps: [
          openByRow(`${LEASES}/row:dynamic-lease:camera`, 'dhcp-lease', 'dynamic-lease:camera', {
            title: 'Открой строку IPCAM двойным щелчком',
            text: 'Это аренда камеры. Поля в ней серые: временную запись править нельзя, сначала её надо закрепить.',
          }),
          press('make-static', 'dlg:dhcp-lease/btn:make-static', (s) => cameraLease(s) !== undefined, {
            title: 'Нажми Make Static',
            text: 'Роутер запомнит MAC камеры и будет всегда давать ей этот адрес. В самой камере ничего менять не надо.',
            tip: 'Во многих версиях такая же кнопка есть над списком: выдели строку и нажми её там.',
          }),
        ],
      },
      {
        id: 'address',
        title: `Сменить адрес на ${PLAN.cameraAddress}`,
        why: 'Закрепился тот адрес, который камера взяла случайно. Дадим ей круглый номер из тех, что оставили свободными.',
        goal: (ctx) => cameraLease(ctx)?.address === PLAN.cameraAddress && !cameraLease(ctx)?.disabled,
        mistake: addressMistake,
        steps: [
          {
            ...openByRow(cameraRow, 'dhcp-lease', '', { title: 'Открой строку камеры ещё раз', text: 'Буква D пропала: запись теперь постоянная, и поля можно менять.' }),
            // id записи заранее не известен: до камеры ученик мог закрепить и чужой адрес.
            done: (s) => s.windows.some((w) => w.key === 'dialog:dhcp-lease' && w.itemId === cameraLease(s)?.id),
          },
          type('dhcp-lease', 'address', PLAN.cameraAddress, {
            title: `Address: ${PLAN.cameraAddress}`,
            text: 'Этот адрес лежит вне пула, поэтому никому другому роутер его не отдаст. И запомнить его проще.',
          }),
          ok('dhcp-lease', {
            title: 'Нажми OK',
            text: 'В жизни камера переедет не сразу, а когда придёт продлевать аренду, обычно через половину срока. Не хочешь ждать — выключи её и включи снова.',
          }),
        ],
      },
      {
        id: 'check',
        title: 'Проверка глазами',
        why: 'По одной строке видно, что адрес больше не убежит.',
        steps: [
          look('camera-fixed', cameraRow, {
            title: 'Проверь строку камеры',
            text: `${PLAN.cameraAddress}, имя IPCAM, статус bound, буквы D нет. Так и должно быть.`,
            tip: 'Увидишь waiting — это не поломка: адрес закреплён, просто устройство сейчас выключено.',
          }),
        ],
      },
    ],
    outro: [
      'DHCP-сервер раздаёт сразу три вещи: адрес, шлюз и DNS. Ошибка в одном поле достанется всем.',
      'Аренда выдаётся на время и продлевается сама.',
      'Make Static нужен тому, к кому ходят другие: камере, принтеру, серверу.',
      'Адреса есть, но сайты пока не открываются: для выхода в интернет нужен NAT, он в следующем квесте.',
    ],
  })
