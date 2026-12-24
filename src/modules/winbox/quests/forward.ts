import { stateBefore, WAN_DROP_RULE } from '@/core/router/presets'
import type { FilterRule, NatRule, RosVersion } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { among, choose, create, defineQuest, look, ok, say, type } from '../engine/steps'
import type { Ctx, QuestDef } from '../engine/types'
import { TURNED } from './shared'

const WAN = 'ether1'
const CAMERA = PLAN.cameraAddress
const OUTER = PLAN.forwardOuterPort
const INNER = PLAN.forwardInnerPort
const FILTER = 'win:firewall/filter'

function natMistake(rule: NatRule): string | typeof TURNED | null {
  if (rule.chain !== 'dstnat') return 'Правило стоит в srcnat, а там меняют отправителя. Нам нужно поменять получателя: открой правило и поставь Chain: dstnat, Action: dst-nat.'
  if (rule.action !== 'dst-nat') return `В Action стоит ${rule.action}. Чтобы отдать пакет камере, нужен dst-nat.`
  if (rule.toAddresses === '') return `Поле To Addresses пустое: роутер не знает, кому отдать пакет. Открой правило, вкладка Action, и впиши ${CAMERA}.`
  if (rule.toAddresses !== CAMERA) return `Правило отдаёт пакеты адресу ${rule.toAddresses}, а камера живёт на ${CAMERA}.`
  if (rule.protocol !== 'tcp' || rule.dstPort !== OUTER) return `Снаружи стучатся по tcp на порт ${OUTER}. Проверь в правиле Protocol и Dst. Port.`
  if (rule.toPorts !== INNER) return `Камера слушает порт ${INNER}, а пакет придёт к ней на ${rule.toPorts || OUTER}. Поправь To Ports.`
  if (rule.inIfaceId !== WAN) return `В In. Interface должен стоять ${PLAN.wanName}, иначе правило ловит не те пакеты.`
  return rule.not.length > 0 ? TURNED : null
}

function filterMistake(rule: FilterRule): string | typeof TURNED | null {
  if (rule.chain !== 'forward') return `Правило стоит в ${rule.chain}, а пакет к камере идёт сквозь роутер. Открой его и поставь Chain: forward.`
  if (rule.action !== 'accept') return `В Action стоит ${rule.action}, а пропускает только accept.`
  if (rule.dstPort === OUTER) return `В Dst. Port стоит ${OUTER}, но с таким портом сюда никто не приходит. Сначала роутер переклеивает адрес, потом проверяет: впиши ${INNER}.`
  if (rule.dstAddress === PLAN.wanAddress) return `В Dst. Address белый адрес роутера, а получатель к этому моменту уже ${CAMERA}.`
  if (rule.dstAddress !== CAMERA || rule.protocol !== 'tcp' || rule.dstPort !== INNER) return `Пропуск должен быть узким: Dst. Address ${CAMERA}, Protocol 6 (tcp), Dst. Port ${INNER}. Открой правило и сверь.`
  if (rule.inIfaceId !== WAN) return `В In. Interface должен стоять ${PLAN.wanName}: пропуск нужен тем, кто пришёл из интернета.`
  return rule.not.length > 0 ? TURNED : null
}

/** Всё, кроме masquerade из прошлого квеста. */
const forwards = among('win:firewall/nat', ({ config }) => config.nat.filter((rule) => rule.action !== 'masquerade' || rule.dstPort !== ''), natMistake)

const BASE_RULES = new Set(stateBefore('forward', 'v6').filter.map((rule) => rule.id))
/** Всё, кроме базовой защиты, которую квест положил в роутер на старте. */
const passes = among(FILTER, ({ config }) => config.filter.filter((rule) => !BASE_RULES.has(rule.id)), filterMistake)

const passRow = (ctx: Ctx) => `${FILTER}/row:${passes.good(ctx)?.id ?? ''}`

/** Пропуск должен стоять выше запрета, а сам запрет - остаться на месте. */
function orderMistake(ctx: Ctx): string | null {
  const { filter } = ctx.config
  const drop = filter.findIndex((rule) => rule.id === WAN_DROP_RULE && !rule.disabled)
  if (drop < 0) return 'Запрет «drop all from WAN to LAN» пропал или выключен, и сеть открыта всему интернету. Верни его кнопкой Undo.'
  const pass = filter.findIndex((rule) => rule.id === passes.good(ctx)?.id)
  return pass < drop ? null : 'Сейчас первым подходит запрет «drop all from WAN to LAN»: пакет выбросят раньше, чем очередь дойдёт до пропуска.'
}

export const forwardQuest = (version: RosVersion): QuestDef =>
  defineQuest({
    id: 'forward',
    version,
    intro: `Камера показывает картинку на ${CAMERA}, порт ${INNER}. Это «серый» адрес, из интернета на него не попасть. Сделаем так: кто снаружи стучится на белый адрес роутера, порт ${OUTER}, попадает к камере.`,
    stages: [
      {
        id: 'nat',
        title: 'Проброс: правило dstnat',
        why: `Снаружи виден только белый адрес ${PLAN.wanAddress}. Роутер переклеит на пакете получателя и отдаст его камере.`,
        goal: (ctx) => forwards.good(ctx) !== undefined,
        mistake: say(forwards.trouble),
        steps: [
          create('win:firewall/nat/btn:add', 'nat-rule', forwards.trouble, {
            title: 'Создай правило NAT',
            text: 'Дорога знакомая: IP, потом Firewall, вкладка NAT и синий плюс. Правило masquerade там уже стоит, второе ему не помешает.',
          }),
          choose('nat-rule', 'chain', 'dstnat', {
            title: 'Chain: dstnat',
            text: 'dst — это destination, получатель. Пакет приходит снаружи, и меняем мы адрес «кому».',
            tip: 'srcnat меняет отправителя, он был нужен для дороги наружу. На живом роутере сначала может стоять именно он, поэтому всегда проверяй это поле.',
          }),
          choose('nat-rule', 'protocol', 'tcp', {
            title: 'Protocol: 6 (tcp)',
            text: 'Камеру открывают в браузере, а он ходит по tcp.',
            tip: 'Пока протокол не выбран, поля портов серые. Это не поломка.',
          }),
          type('nat-rule', 'dstPort', OUTER, { title: `Dst. Port: ${OUTER}`, text: 'Порт, в который стучатся снаружи. Номер выбираешь сам, лишь бы его ещё никто не занял.' }),
          choose('nat-rule', 'inIfaceId', WAN, {
            title: `In. Interface: ${PLAN.wanName}`,
            text: 'Правило касается только пакетов, которые пришли от провайдера.',
            tip: `Оставишь пустым — роутер перехватит и твои запросы: откроешь чужой сайт на порту ${OUTER}, а попадёшь на свою камеру.`,
          }),
          choose('nat-rule', 'action', 'dst-nat', {
            title: 'Action: dst-nat',
            text: 'Вкладка Action отвечает на вопрос «что сделать»: подменить получателя.',
            tip: 'redirect в том же списке не подойдёт: он отдаёт пакет самому роутеру.',
          }),
          type('nat-rule', 'toAddresses', CAMERA, {
            title: `To Addresses: ${CAMERA}`,
            text: 'Новый получатель — камера. Вот зачем мы закрепили за ней адрес: сменится он, и проброс поведёт в пустоту.',
            tip: 'Забыть это поле легко, оно на другой вкладке. А без него до камеры никто не дойдёт.',
          }),
          type('nat-rule', 'toPorts', INNER, {
            title: `To Ports: ${INNER}`,
            text: `Камера слушает порт ${INNER}. Снаружи ${OUTER}, внутри ${INNER}: роутер переклеит и номер порта.`,
            tip: 'Когда оба номера одинаковые, поле можно оставить пустым.',
          }),
          ok('nat-rule', { title: 'Нажми OK', text: 'Адрес роутер теперь переклеивает. Но к камере пакет ещё не попадёт: дальше его проверяют на вкладке Filter Rules.' }),
        ],
      },
      {
        id: 'read',
        title: 'Прочитай охрану сверху вниз',
        why: 'Эти семь правил положил в роутер сам тренажёр в начале квеста. Роутер идёт по ним сверху вниз и останавливается на первом подходящем.',
        steps: [
          look('answers', `${FILTER}/row:filter:1`, {
            title: 'Ответы пропустить',
            text: 'Цепочка input — пакеты самому роутеру. Первое правило впускает продолжение начатых разговоров: был вопрос, пришёл ответ.',
            tip: 'Строка с ;;; — подпись для людей. Роутер её не читает.',
          }),
          look('invalid', `${FILTER}/row:filter:2`, { title: 'Мусор выбросить', text: 'drop — «молча выбросить». invalid — пакеты, которые не подходят ни к одному разговору.' }),
          look('ping', `${FILTER}/row:filter:3`, {
            title: 'На ping ответить',
            text: 'icmp — это ping и другие служебные сообщения сети. Роутер на них отвечает, чтобы было видно: он жив.',
            tip: 'Поэтому удачный ping на белый адрес ничего не говорит о пробросе: отвечает роутер, а не камера.',
          }),
          look('router', `${FILTER}/row:filter:4`, { title: 'Остальных к роутеру не пускать', text: `Всё прочее, что пришло с ${PLAN.wanName}, выбрасываем. Иначе из интернета подбирали бы пароль к самому роутеру.`, tip: 'На своём роутере, сброшенном без заводских настроек, этих правил нет. Создай все семь в том же порядке до того, как воткнёшь кабель провайдера.' }),
          look('through', `${FILTER}/row:filter:5`, {
            title: 'Дальше цепочка forward',
            text: 'Это пакеты, которые идут сквозь роутер: от ноутбука к сайту или снаружи к камере. Начало такое же: ответы пропустить, мусор выбросить.',
          }),
          look('wall', `${FILTER}/row:${WAN_DROP_RULE}`, {
            title: 'Вот кто остановит пакет к камере',
            text: 'drop all from WAN to LAN: ничего нового из интернета внутрь не пускать. Правило нужное, но и к камере оно никого не пустит.',
          }),
        ],
      },
      {
        id: 'pass',
        title: 'Пропуск к камере',
        why: 'Запрет не трогаем, он бережёт всю сеть. Добавим узкий пропуск: только к камере и только на один порт.',
        goal: (ctx) => passes.good(ctx) !== undefined,
        mistake: say(passes.trouble),
        steps: [
          create(`${FILTER}/btn:add`, 'filter-rule', passes.trouble, { title: 'Создай правило в Filter Rules', text: 'Синий плюс на этой же вкладке. Окно похоже на NAT, только решает оно другое: пустить или нет.' }),
          choose('filter-rule', 'chain', 'forward', {
            title: 'Chain: forward',
            text: 'Пакет идёт к камере, то есть сквозь роутер. WinBox обычно сам подставляет forward.',
            tip: 'input здесь не поможет: он про пакеты самому роутеру.',
          }),
          type('filter-rule', 'dstAddress', CAMERA, { title: `Dst. Address: ${CAMERA}`, text: 'Получатель уже камера, а не белый адрес: правило NAT переклеило его раньше.' }),
          choose('filter-rule', 'protocol', 'tcp', { title: 'Protocol: 6 (tcp)', text: 'Тот же, что в правиле NAT. Без него порт не вписать.' }),
          type('filter-rule', 'dstPort', INNER, {
            title: `Dst. Port: ${INNER}, а не ${OUTER}`,
            text: `Сначала роутер переклеивает адрес, потом проверяет, поэтому в фильтре порт ${INNER}, а не ${OUTER}.`,
            tip: `С портом ${OUTER} правило не сработает ни разу, и счётчик Packets так и останется нулём.`,
          }),
          choose('filter-rule', 'inIfaceId', WAN, { title: `In. Interface: ${PLAN.wanName}`, text: 'Пропуск нужен только тем, кто пришёл из интернета.' }),
          choose('filter-rule', 'action', 'accept', {
            title: 'Action: accept',
            text: 'accept — «пропустить». WinBox подставляет его сам, но заглянуть на вкладку Action полезно: drop в том же списке сделает ровно наоборот.',
          }),
          ok('filter-rule', { title: 'Нажми OK', text: 'Правило встанет в самый низ, под запрет. Сейчас это поправим.' }),
        ],
      },
      {
        id: 'order',
        title: 'Поднять пропуск выше запрета',
        why: 'Новое правило WinBox ставит в самый низ, а порядок здесь решает всё: работает первое подходящее.',
        goal: (ctx) => orderMistake(ctx) === null,
        mistake: orderMistake,
        steps: [
          {
            id: 'drag',
            title: 'Перетащи accept выше «drop all from WAN to LAN»',
            text: 'Возьми новую строку мышкой и отпусти над запретом. Тогда роутер сначала увидит пропуск, а всех остальных по-прежнему остановит запрет.',
            target: passRow,
            action: { do: 'drag', before: WAN_DROP_RULE },
            done: () => false,
          },
        ],
      },
    ],
    outro: [
      `Получателя роутер меняет до проверки: в NAT порт ${OUTER}, в фильтре уже ${INNER}. На выходе в интернет наоборот: сначала фильтр, потом masquerade.`,
      `Проброс снаружи работает, только если адрес от провайдера белый. Посмотри на ${PLAN.wanName} в IP > Addresses: начинается с 10., 100.64–127., 172.16–31. или 192.168. — он серый, и правила тут не помогут.`,
      'Проброс не работает — первым делом посмотри, не стоит ли над пропуском запрет.',
      'На заводских настройках отдельный пропуск не нужен: там последнее правило называется «drop all from WAN not DSTNATed» и проброшенные пакеты не трогает.',
      `Проверяй проброс с телефона через мобильный интернет. Из своей сети по белому адресу так не зайти: пакет приходит не с ${PLAN.wanName}.`,
      'Камера теперь видна всему интернету. Одного пароля мало: по http он идёт открытым текстом, а в прошивках камер находят дыры. Безопаснее заходить к ней через VPN или вписать в Src. Address только тот адрес, с которого смотришь.',
    ],
  })
