import { ifaceById, ifaceName } from '@/core/router/edit'
import type { RosVersion, ServiceName } from '@/core/router/types'
import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { listName } from '../config/iface-lists'
import { masterOf } from '../config/matcher'
import { among, choose, create, defineQuest, live, look, many, ok, open, openByRow, orRepair, press, say, type, typeOwn, type FindTrouble, type StepText } from '../engine/steps'
import type { Ctx, QuestDef, QuestStage, QuestStep, Snapshot } from '../engine/types'
import { BRIDGE } from './shared'

const NAME = PLAN.adminName
const LIST = PLAN.lanList
const LAN = PLAN.lanNetwork
const USERS = 'win:users/users'
const SERVICES = 'win:services/services'
const MEMBERS = 'win:interfaces/interface-list'
const MAC = 'win:mac-server/sessions'
const FILTER = 'win:firewall/filter'
/** Правило «drop all from WAN to router» из базовой защиты квеста 4. */
const WALL = 'filter:4'

const windowOf = (s: Snapshot, id: string) => s.windows.find((w) => w.key === `window:${id}`)
const isSelected = (s: Snapshot, windowId: string, rowId: string) => windowOf(s, windowId)?.selected === rowId

// ---------- пользователь ----------

const MIN_PASSWORD = 12
const longEnough = (password: string) => password.length >= MIN_PASSWORD

/** Все, кроме admin с завода. Его запись узнаём по id: имя ученик мог и сменить. */
const users = among(USERS, ({ config }) => config.users.filter((user) => user.name !== 'admin'), (user) => {
  if (user.id === 'users:1') return { fix: 'open', field: { dialog: 'user', key: 'name', value: 'admin' }, text: 'Переименован сам admin, а пароль у него прежний. Верни ему имя admin и создай рядом своего пользователя: так останется запасной вход, пока новый не проверен.' }
  if (user.name !== NAME) return `Пользователь есть, но называется ${user.name}. Открой его двойным щелчком и впиши в Name ${NAME}.`
  if (user.group !== 'full') return `У ${NAME} группа ${user.group}: настраивать роутер целиком она не даст. Открой запись двойным щелчком и выбери Group: full.`
  return longEnough(user.password) ? null : { fix: 'remove', text: `Пароль у ${NAME} короче ${MIN_PASSWORD} знаков, такой подбирают программой. Проще удалить запись красным минусом и создать заново.` }
})

const userDialog = (s: Snapshot) => s.windows.find((w) => w.key === 'dialog:user')

/** Переименованному admin возвращаем имя, но нового пользователя из его записи не делаем: шаги с полями ждут другого окна. */
const createUser = (texts: StepText): QuestStep => {
  const step = create(`${USERS}/btn:add`, 'user', users.trouble, texts)
  return { ...step, done: (s, stepId) => step.done(s, stepId) && userDialog(s)?.itemId !== 'users:1' }
}

/** Второй раз - тот же пароль, что ученик только что вписал, свой или учебный. */
const confirmPassword = (texts: StepText): QuestStep => {
  const draft = (s: Snapshot) => userDialog(s)?.draft ?? {}
  return {
    id: 'user.confirmPassword',
    ...texts,
    target: 'dlg:user/field:confirmPassword',
    action: (s) => ({ do: 'type', value: String(draft(s).password ?? '') }),
    done: (s) => draft(s).confirmPassword === draft(s).password,
  }
}

const adminOff = ({ config }: Ctx) => !config.users.some((user) => user.name === 'admin' && !user.disabled)

// ---------- службы ----------

const serviceOf = ({ config }: Ctx, name: ServiceName) => config.services.find((service) => service.name === name)
const isOff = (name: ServiceName) => (ctx: Ctx) => serviceOf(ctx, name)?.disabled === true

/** Под руку легко попадается соседняя строка: выключил winbox - и в роутер больше не войти. */
const winboxOff: FindTrouble = (ctx) =>
  isOff('winbox')(ctx) ? { list: SERVICES, id: 'service:winbox', fix: 'enable', text: 'Выключена служба winbox, а через неё входит сама программа. На живом роутере новое окно WinBox по адресу уже не открылось бы. Выдели строку и нажми синюю галочку.' } : null

const winboxTrouble: FindTrouble = (ctx) => {
  const from = serviceOf(ctx, 'winbox')?.availableFrom ?? []
  if (isOff('winbox')(ctx) || from.length === 0) return winboxOff(ctx)
  if (winboxNarrow(ctx)) return null
  const me = ctx.runtime.hosts.laptop.address ?? PLAN.laptopAddress
  const locked = !from.some((net) => inCidr(me, net))
  const text = locked ? `В Available From стоит ${from.join(', ')}, а твой ноутбук живёт на ${me}. Дверь заперта и для тебя: новое окно WinBox роутер не пустит.` : `В Available From стоит ${from.join(', ')}, а нужна вся своя сеть и только она.`
  return { list: SERVICES, id: 'service:winbox', fix: 'open', text: `${text} Открой winbox двойным щелчком и оставь одну строку: ${LAN}.` }
}
const winboxNarrow = (ctx: Ctx) => {
  const winbox = serviceOf(ctx, 'winbox')
  return winbox !== undefined && !winbox.disabled && winbox.availableFrom.length === 1 && winbox.availableFrom[0] === LAN
}

/** Строка и красный крестик одним шагом: на первой службе ученик уже видел это по отдельности. */
const switchOff = (name: ServiceName, texts: StepText): QuestStep => {
  const row = `service:${name}`
  return orRepair(press(`off-${name}`, (s) => `${SERVICES}/${isSelected(s, 'services', row) ? 'btn:disable' : `row:${row}`}`, isOff(name), texts), winboxOff)
}

// ---------- список LAN ----------

const lists = among('win:iface-lists/lists', ({ config }) => config.ifaceLists, (list) =>
  list.name === LIST ? null : `Список есть, но называется ${list.name}. Большие и маленькие буквы роутер различает. Открой его двойным щелчком и впиши ${LIST}.`,
)
const lanId = (ctx: Ctx) => lists.good(ctx)?.id

const inLan = (ctx: Ctx) => ctx.config.ifaceListMembers.filter((member) => member.listId === lanId(ctx) && !member.disabled)
/** Провайдер или гости среди своих: им открылось бы всё, что мы сейчас разрешим для LAN. */
const stranger = (ctx: Ctx) => inLan(ctx).find(({ ifaceId }) => ifaceId === 'ether1' || ifaceById(ctx.config, ifaceId)?.kind === 'vlan')
const hasBridge = (ctx: Ctx) => inLan(ctx).some((member) => member.ifaceId === BRIDGE)

const memberTrouble: FindTrouble = (ctx) => {
  const { config } = ctx
  const alien = stranger(ctx)
  if (alien) return { list: MEMBERS, id: alien.id, fix: 'remove', text: `В список ${LIST} попал ${ifaceName(config, alien.ifaceId)}, а там ${alien.ifaceId === 'ether1' ? 'провайдер' : 'гости'}. Всё, что откроем для своих, откроется и им. Выдели строку и нажми красный минус.` }
  const last = config.ifaceListMembers.at(-1)
  if (!last || hasBridge(ctx)) return null
  const at = { list: MEMBERS, id: last.id }
  if (last.disabled) return { ...at, fix: 'enable', text: 'Запись есть, но она выключена, строка серая. Выдели её и нажми синюю галочку.' }
  if (last.listId !== lanId(ctx)) return { ...at, fix: 'open', text: `Запись попала в список ${listName(ctx, last.listId)}, а нужен ${LIST}. Открой её двойным щелчком и смени List.` }
  const name = ifaceName(config, last.ifaceId)
  const why = masterOf(ctx, last.ifaceId) === null ? `Записан ${name}, а свои живут за ${PLAN.bridgeName}.` : `Записан ${name}, но это порт внутри моста, и сам по себе он уже не считается.`
  return { ...at, fix: 'open', text: `${why} Открой запись двойным щелчком и выбери Interface: ${PLAN.bridgeName}.` }
}

/** Настройка со списком интерфейсов: кнопка окна, одно поле, OK. */
function accessStage(stage: Omit<QuestStage, 'steps' | 'goal'> & { button: string; dialog: string; key: string; now: (ctx: Ctx) => string; want: (ctx: Ctx) => string | undefined; texts: { open: StepText; field: StepText; ok: StepText } }): QuestStage {
  const { button, dialog, key, now, want, texts, ...rest } = stage
  return {
    ...rest,
    goal: (ctx) => want(ctx) !== undefined && now(ctx) === want(ctx),
    steps: [open(button, dialog, texts.open), live(want, (value) => choose(dialog, key, value, texts.field)), ok(dialog, texts.ok)],
  }
}

// ---------- правило, которое закрывает роутер снаружи ----------

const wall = ({ config }: Ctx) => config.filter.find((rule) => rule.id === WALL)
const wallTrouble: FindTrouble = (ctx) =>
  wall(ctx)?.disabled ? { list: FILTER, id: WALL, fix: 'enable', text: 'Правило выключено, строка серая. Сейчас роутер открыт всему интернету. Выдели её и нажми синюю галочку.' } : null

/** Прочитать правило мало, оно должно ещё и работать. */
const readWall = ((): QuestStep => {
  const read = look('see', `${FILTER}/row:${WALL}`, {
    title: 'Найди drop all from WAN to router',
    text: `input — пакеты самому роутеру, In. Interface ${PLAN.wanName} — от провайдера. Всё новое оттуда выбрасываем, не глядя на порт: и WinBox, и ssh, и DNS. Чужому роутер просто не ответит.`,
    tip: `На заводской настройке то же делает правило «drop all not coming from LAN»: в нём стоит In. Interface List со знаком «!» и списком ${LIST}.`,
  })
  return orRepair({ ...read, done: (s, stepId) => read.done(s, stepId) && wall(s)?.disabled === false }, wallTrouble)
})()

export const secureQuest = (version: RosVersion): QuestDef =>
  defineQuest({
    id: 'secure',
    version,
    intro: 'Сеть работает, а сам роутер стоит с заводскими дверями: имя admin знают все, служб включено семь. В 2018 году в WinBox нашли дыру: с роутеров, открытых в интернет, пароли крали тысячами, а сами роутеры потом заставляли атаковать чужие сайты. Закроем всё, кроме одной двери для своих.',
    stages: [
      {
        id: 'user',
        title: 'Свой пользователь',
        why: 'Чтобы войти, чужому нужны имя и пароль. Пока имя admin, половина уже угадана.',
        goal: (ctx) => users.good(ctx) !== undefined,
        mistake: say(users.trouble),
        steps: [
          createUser({
            title: 'Создай пользователя',
            text: 'System, потом Users и синий плюс. Это не почта и не Wi-Fi: здесь только те, кто входит в сам роутер.',
          }),
          type('user', 'name', NAME, {
            title: `Name: ${NAME}`,
            text: 'На работе у каждого админа своё имя. Тогда в журнале видно, кто заходил, а уволился человек — выключают одну запись.',
          }),
          choose('user', 'group', 'full', {
            title: 'Group: full',
            text: 'Группа — это набор прав. full может всё, и хотя бы один такой человек роутеру нужен.',
            tip: 'read звучит безобидно, но с ним можно перезагрузить роутер и увидеть пароли. Для наблюдателя делают отдельную группу.',
          }),
          typeOwn('user', 'password', PLAN.adminPassword, {
            title: 'Password: длинный пароль',
            text: `Не короче ${MIN_PASSWORD} знаков, можно свой. Короткий пароль программа переберёт, а каждый лишний знак умножает ей работу в десятки раз. Проще всего запомнить несколько случайных слов.`,
            tip: 'RouterOS примет и пустой пароль, без предупреждения. На живом роутере учебный пароль не бери, придумай свой.',
          }, longEnough),
          confirmPassword({ title: 'Confirm Password: ещё раз', text: 'Тот же пароль. Под точками опечатку не видно, а восстановить забытый пароль нельзя: только сброс роутера.' }),
          ok('user', { title: 'Нажми OK', text: 'Allowed Address пока оставь пустым. Сначала надо убедиться, что вход работает.' }),
        ],
      },
      {
        id: 'admin',
        title: 'Выключить admin',
        why: 'Новый ключ есть, пора убрать старый. Порядок здесь важнее скорости.',
        goal: adminOff,
        steps: [
          look('try', (s) => `${USERS}/row:${users.good(s)?.id ?? ''}`, {
            title: 'Сначала проверь новый ключ',
            text: `На живом роутере здесь остановись. Это окно WinBox не закрывай, открой второе и войди как ${NAME}. Вошло — только тогда трогай admin.`,
            tip: 'Опечатка в пароле и выключенный admin вместе дают запертый роутер. Открытое первое окно спасает: из него всё можно вернуть.',
          }),
          press('pick-admin', `${USERS}/row:users:1`, (s) => isSelected(s, 'users', 'users:1'), { title: 'Выдели строку admin', text: 'Один щелчок. Кнопки наверху действуют на выделенную строку.' }),
          press('disable-admin', `${USERS}/btn:disable`, adminOff, {
            title: 'Нажми красный крестик',
            text: 'Крестик выключает, минус удаляет. Выключенного легко вернуть, поэтому первый месяц хватит крестика.',
            tip: 'Последнего включённого пользователя с группой full роутер не отдаст: user is last one with full access permissions. И запомни: сброс настроек вернёт admin с заводским паролем.',
          }),
        ],
      },
      {
        id: 'telnet',
        title: 'Закрыть telnet',
        why: 'Служба — это дверь в роутер на своём порту. Включённая дверь ждёт гостей, даже если ты про неё не знаешь.',
        goal: isOff('telnet'),
        mistake: say(winboxOff),
        steps: [
          orRepair(
            press('pick', `${SERVICES}/row:service:telnet`, (s) => isSelected(s, 'services', 'service:telnet'), {
              title: 'Выдели строку telnet',
              text: 'IP, потом Services. telnet — текстовая консоль из времён, когда в сетях все друг другу верили: имя и пароль идут по проводу открытым текстом.',
              tip: 'Кто сидит в той же сети и записывает пакеты, прочитает такой пароль глазами.',
            }),
            winboxOff,
          ),
          orRepair(press('off', `${SERVICES}/btn:disable`, isOff('telnet'), { title: 'Нажми красный крестик', text: 'Строка посереет, слева появится X. Удалить службу нельзя, только выключить.' }), winboxOff),
        ],
      },
      {
        id: 'services',
        title: 'И остальные лишние',
        why: 'Правило простое: не пользуешься — выключи. Понадобится, включишь синей галочкой.',
        mistake: say(winboxOff),
        steps: [
          switchOff('ftp', { title: 'Выключи ftp', text: 'Передача файлов, пароль тоже идёт открытым. Файлы с роутера удобнее забирать мышкой из окна Files.' }),
          switchOff('www', { title: 'Выключи www', text: 'WebFig, настройка роутера в браузере, по http без шифрования. Мы ходим через WinBox.', tip: 'Нужен именно браузер? Тогда сначала настраивают www-ssl с сертификатом, а www всё равно выключают.' }),
          switchOff('api', { title: 'Выключи api', text: 'Дверь для программ: по ней роутером управляют скрипты и системы учёта. У нас таких нет.' }),
          switchOff('api-ssl', { title: 'Выключи api-ssl', text: 'Та же дверь для программ, только с шифрованием. Тоже не нужна.' }),
          look('ssh', `${SERVICES}/row:service:ssh`, {
            title: 'А ssh — на твой выбор',
            text: `Тоже консоль, но шифрованная. Многие админы её оставляют: запасной вход, когда под рукой нет WinBox. Не пользуешься — выключи так же, квест примет оба варианта. Оставляешь — открой двойным щелчком и впиши в Available From свою сеть, ${LAN}. Иначе пароль сможет подбирать любой гость из соседней сети.`,
            tip: 'Перенести ssh на другой порт почти не помогает: порты перебирают все подряд.',
          }),
        ],
      },
      {
        id: 'winbox',
        title: 'WinBox — только из своей сети',
        why: 'Одна дверь остаётся нам. Повесим на неё список, кого пускать: гостям из соседней сети роутер настраивать незачем.',
        goal: winboxNarrow,
        mistake: say(winboxTrouble),
        steps: [
          orRepair(openByRow(`${SERVICES}/row:service:winbox`, 'service', 'service:winbox', { title: 'Открой winbox двойным щелчком', text: 'Порт 8291: на него стучится сама программа WinBox.' }), winboxTrouble),
          many('service', 'availableFrom', [LAN], {
            title: `Available From: ${LAN}`,
            text: 'С каких адресов пускать. Пустое поле значит «с любых». Если ssh остался включён, потом впиши ту же сеть и ему.',
            tip: 'Впиши сеть, в которой сидишь сам, иначе следующий вход не состоится. Появится VPN — его сеть добавляют сюда второй строкой.',
          }),
          ok('service', {
            title: 'Нажми OK',
            text: 'Чужому роутер теперь откажет. Но порт от этого не исчез: на стук по нему роутер отвечает и сразу закрывает. От интернета порт прячет Firewall, до него дойдём в конце.',
          }),
        ],
      },
      {
        id: 'list',
        title: `Список ${LIST}`,
        why: 'Дальше роутер будет спрашивать не адрес, а с какой стороны пришли. Стороны называют списками интерфейсов.',
        goal: (ctx) => lists.good(ctx) !== undefined,
        mistake: say(lists.trouble),
        steps: [
          press('open-lists', `${MEMBERS}/btn:lists`, (s) => windowOf(s, 'iface-lists') !== undefined, { title: 'Нажми кнопку Lists', text: 'Она на вкладке Interface List в окне Interfaces. Сначала заводим сам список, потом записываем в него интерфейсы.' }),
          create('win:iface-lists/lists/btn:add', 'iface-list', lists.trouble, { title: 'Создай список', text: 'Строки all, none и dynamic роутер держит сам. Добавим свою.' }),
          type('iface-list', 'name', LIST, { title: `Name: ${LIST}`, text: 'LAN — свои. На заводской настройке список называется так же, и любой админ сразу поймёт, о чём речь.' }),
          ok('iface-list', { title: 'Нажми OK', text: 'Пока это пустой ярлык: в списке никого нет.' }),
        ],
      },
      {
        id: 'member',
        title: `Записать мост в ${LIST}`,
        why: 'Список избавляет от правок в пяти местах. Появится новая рабочая сеть — допишешь её сюда, и её узнают все настройки сразу.',
        goal: (ctx) => hasBridge(ctx) && stranger(ctx) === undefined,
        mistake: say(memberTrouble),
        steps: [
          create(`${MEMBERS}/btn:add`, 'iface-list-member', memberTrouble, { title: 'Добавь запись', text: 'Синий плюс на вкладке Interface List. Одна запись — один интерфейс в одном списке.' }),
          live(lanId, (id) => choose('iface-list-member', 'listId', id, { title: `List: ${LIST}`, text: 'В какой список записываем.' })),
          choose('iface-list-member', 'ifaceId', BRIDGE, {
            title: `Interface: ${PLAN.bridgeName}`,
            text: 'Записываем мост, а не порты: порты внутри него поодиночке уже не считаются.',
            tip: `Ни ${PLAN.wanName}, ни ${PLAN.guestVlanName} сюда не добавляй: провайдер и гости — не свои.`,
          }),
          ok('iface-list-member', { title: 'Нажми OK', text: `Теперь ${LIST} — это всё, что за мостом: ноутбук, камера и домашний Wi-Fi.` }),
        ],
      },
      accessStage({
        id: 'mac-telnet',
        title: 'Консоль по MAC — закрыть',
        why: 'В MikroTik можно войти и без IP, прямо по MAC-адресу. IP Firewall такой вход не видит: пакеты идут мимо него. Поэтому закрывают его отдельно.',
        mistake: ({ config }) => (['all', 'none'].includes(config.macAccess.macTelnet) ? null : 'В MAC Telnet Server остался список. Консоль без шифрования не нужна и своим: выбери none.'),
        button: `${MAC}/btn:mac-telnet`,
        dialog: 'mac-telnet-server',
        key: 'macTelnet',
        now: ({ config }) => config.macAccess.macTelnet,
        want: () => 'none',
        texts: {
          open: { title: 'Нажми MAC Telnet Server', text: 'Tools, потом MAC Server. Наверху три кнопки, по одной на каждый вид входа.' },
          field: { title: 'Allowed Interface List: none', text: 'none — ни с каких интерфейсов. Сейчас там all, то есть и со стороны провайдера тоже.', tip: 'По MAC достают только соседи по одному проводу или Wi-Fi, а не весь интернет. Но сосед по дому у того же провайдера — тоже сосед.' },
          ok: { title: 'Нажми OK', text: 'Консоль по MAC закрыта для всех.' },
        },
      }),
      accessStage({
        id: 'mac-winbox',
        title: 'WinBox по MAC — только своим',
        why: 'Этот вход не закрываем совсем. Ошибёшься в адресах, и по IP роутер пропадёт, а по MAC с ноутбука в него ещё войдёшь.',
        mistake: (ctx) => {
          const now = ctx.config.macAccess.macWinbox
          if (now === 'all' || now === lanId(ctx)) return null
          return now === 'none' ? `Стоит none: теперь по MAC не войдёт никто, и ты тоже. Пока учишься, запасная дверь нужна. Выбери ${LIST}.` : `Стоит ${listName(ctx, now)}, а твоего моста в этом списке может не быть. Выбери ${LIST}.`
        },
        button: `${MAC}/btn:mac-winbox`,
        dialog: 'mac-winbox-server',
        key: 'macWinbox',
        now: ({ config }) => config.macAccess.macWinbox,
        want: lanId,
        texts: {
          open: { title: 'Нажми MAC WinBox Server', text: 'Соседняя кнопка в том же окне.' },
          field: { title: `Allowed Interface List: ${LIST}`, text: 'Вот и пригодился список: по MAC пустят только тех, кто за мостом.' },
          ok: { title: 'Нажми OK', text: 'Со стороны провайдера и из гостевой сети этой двери больше нет.', tip: 'Третью кнопку, MAC Ping Server, можно не трогать: войти через неё нельзя. На работе галочку там обычно снимают.' },
        },
      }),
      accessStage({
        id: 'neighbors',
        title: 'Не представляться чужим',
        why: 'Роутер сам, без вопросов, объявляет соседям своё имя, модель и версию RouterOS. По версии чужой сразу знает, какие дыры пробовать.',
        mistake: (ctx) => {
          const now = ctx.config.macAccess.discovery
          if (now === 'static' || now === lanId(ctx)) return null
          return now === 'none' ? `Стоит none: роутер пропадёт и из твоего списка Neighbors в WinBox. Выбери ${LIST}, тогда его увидят только свои.` : `Стоит ${listName(ctx, now)}. Нужен список ${LIST}: только своя сеть.`
        },
        button: 'win:neighbors/neighbors/btn:discovery-settings',
        dialog: 'discovery-settings',
        key: 'discovery',
        now: ({ config }) => config.macAccess.discovery,
        want: lanId,
        texts: {
          open: { title: 'Нажми Discovery Settings', text: 'IP, потом Neighbors. В списке соседи, которых слышит роутер, а кнопка решает, кому он рассказывает о себе.' },
          field: {
            title: `Interface: ${LIST}`,
            text: `Поле называется Interface, но выбирают в нём список. Сейчас там ${version === 'v7' ? 'static, то есть все постоянные интерфейсы' : 'dynamic со знаком «!», то есть все, кроме временных'}. Порт провайдера тоже среди них.${version === 'v6' ? ` На живом роутере «!» — отдельный квадратик перед полем. Сними его: вместе с ним ${LIST} значит «все, кроме своих», ровно наоборот.` : ''}`,
            tip: 'На этих объявлениях держится вкладка Neighbors в окне входа WinBox, поэтому для своих их оставляют.',
          },
          ok: { title: 'Нажми OK', text: 'Своим роутер виден по-прежнему, провайдеру и гостям — нет.' },
        },
      }),
      {
        id: 'wall',
        title: 'Главный замок уже стоит',
        why: 'До сих пор закрывали двери поодиночке. От всего интернета роутер прячет одно правило, и его надо знать в лицо.',
        mistake: (ctx) => (wall(ctx) ? say(wallTrouble)(ctx) : 'Правило «drop all from WAN to router» пропало, и роутер открыт всему интернету. Верни его кнопкой Undo.'),
        steps: [
          readWall,
        ],
      },
    ],
    outro: [
      'Порядок смены admin: создать своего, войти им во втором окне, только потом выключить старого.',
      'От интернета роутер закрывает Firewall, цепочка input. Available From — второй замок, от тех, кто уже внутри: например, от гостей.',
      'Вход по MAC живёт мимо IP Firewall. Его закрывают в Tools > MAC Server.',
      'DNS снаружи проверь отдельно: галочка Allow Remote Requests нужна своим, а от интернета её прикрывает то же правило input. Выключишь правило — роутер начнёт отвечать всему миру.',
      'Загляни ещё в два места: IP > UPnP держи выключенным, иначе любая программа в сети сама откроет себе порт. В Tools > BTest Server сними Enabled: проверка скорости с завода включена.',
      'Без обновлений всё это стареет. К ним вернёмся в квесте 10.',
    ],
    compare: [
      { task: 'Поля нового пользователя', v6: 'Имя, группа, адреса, пароль', v7: 'В свежих версиях ещё Inactivity Timeout и Inactivity Policy' },
      { task: 'IP > Services', v6: 'Port, Available From, Certificate', v7: 'Прибавились VRF и Max Sessions' },
      { task: 'Discovery Settings на пустом роутере', v6: 'Interface: !dynamic', v7: 'Interface: static' },
    ],
  })
