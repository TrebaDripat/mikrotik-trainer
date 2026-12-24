import type { Change, Line } from './plan'
import { inCloud, type Bench, type Drift } from './stand'

/** Что сказать под экраном терминала. choice - расхождение: рядом две кнопки, код или облако. */
export interface Advice {
  text: string
  tone?: 'warn' | 'good'
  choice?: true
}

/** Начало уже сделано: init скачивает провайдера, без него Terraform не умеет говорить с облаком. */
export const INIT: Line[] = [
  { text: '$ terraform init', tone: 'in' },
  { text: 'Initializing the backend...' },
  { text: 'Initializing provider plugins...' },
  { text: '- Finding hashicorp/aws versions matching "~> 6.75"...' },
  { text: '- Installing hashicorp/aws v6.75.0...' },
  { text: '- Installed hashicorp/aws v6.75.0 (signed by HashiCorp)' },
  { text: '…', tone: 'dim' },
  { text: 'Terraform has been successfully initialized!', tone: 'good' },
]

export const HELLO: Advice = { text: 'Слева текст, рядом пустое облако. Нажми `plan`: Terraform сравнит их и скажет, что собирается сделать. Менять он пока ничего не будет.' }
export const BACK: Advice = { text: 'Облако такое же, каким осталось в прошлый раз. Поменяй что-нибудь в тексте и посмотри план или позови коллегу.' }
export const EDITED: Advice = { text: 'Текст изменился, облако ещё нет. Что это для него значит, покажет `plan`.' }
export const CANCELLED: Advice = { text: 'В облаке всё как было: любой ответ, кроме `yes`, отменяет работу.' }
export const WORKING: Advice = { text: 'Terraform сам выбирает порядок: сначала то, на что ссылаются остальные. Где в файле стоит блок, ему всё равно.' }
export const ADOPTED: Advice = { text: 'Теперь в коде то же, что в облаке. Проверь себя: `plan` должен ответить `No changes`.' }
export const BROKEN: Advice = { tone: 'warn', text: 'В тексте есть ссылка на то, чего в нём уже нет: соседний блок выключен. Terraform остановился сам, облако он не трогал.' }

export const SAID: Record<Drift, string> = {
  size: 'Вчера вечером магазин тормозил, я зашёл в консоль AWS и кое-что подправил. Сказать забыл.',
  port: 'Проверял одну штуку прямо в консоли. Вроде вернул всё, как было.',
}
export const VISITED: Advice = { text: 'В тексте об этом ни слова. Запусти `plan`: он сравнит текст с облаком и покажет, что тронули.' }

const lost = (orders: number) => (orders > 0 ? ` Вместе с ней пропадут ${orders} заказов.` : '')
const find = (changes: readonly Change[], address: string) => changes.find((change) => change.address.startsWith(address))

/** Правка коллеги в плане: что это и кто здесь прав. */
function driftAdvice(bench: Bench, drift: Drift): Advice {
  if (drift === 'size') return { choice: true, text: 'Серверы в коде никто не трогал, а план хочет их менять. Значит, поправили само облако: слева от стрелки размер, который там сейчас, справа тот, что в коде. Нужен новый размер — запиши его в код. Не нужен — `apply` вернёт прежний.' }
  const right = inCloud(bench.cloud, 'port') === '443' ? 'поэтому здесь прав Илья, а код отстал' : 'поэтому здесь прав код: `apply` вернёт порт на место'
  return { choice: true, text: `Правило в коде прежнее, а план хочет его менять. Значит, порт поменяли в самом облаке: слева от стрелки тот, что открыт сейчас, справа тот, что в коде. Покупатели приходят на \`443\`, ${right}.` }
}

/** Как читать план, который сейчас на экране. */
export function planAdvice(bench: Bench, changes: readonly Change[], adopted: boolean): Advice {
  if (adopted) return { tone: 'good', text: 'Расхождения больше нет, и облако никто не трогал. Правка Ильи записана в тексте: в Git будет видно, кто и зачем её сделал.' }
  if (changes.length === 0) return bench.cloud.length === 0 ? { text: 'Все блоки выключены, строить нечего.' } : { tone: 'good', text: 'Текст и облако совпадают, делать нечего. В обычный день `plan` так и должен отвечать.' }
  const db = find(changes, 'aws_db_instance.')
  if (db?.action === 'replace') return { tone: 'warn', text: `\`forces replacement\` значит, что на месте это не поменять. Базу удалят и создадут заново пустой.${lost(bench.orders)} Отвечай «нет» и верни в коде, как было.` }
  if (db?.action === 'delete') return { tone: 'warn', text: `Знак \`-\` стоит у базы: её удалят.${lost(bench.orders)} Если это не нарочно, отвечай «нет» и включи блок обратно.` }
  if (bench.drift) return driftAdvice(bench, bench.drift)
  if (changes.some((change) => change.action === 'delete')) return { text: 'Знак `-` значит «удалю». Этого больше нет в тексте, поэтому Terraform уберёт это и из облака. Такие строки в плане ищут первыми.' }
  const servers = changes.filter((change) => change.type === 'aws_instance' && change.action === 'update').length
  if (servers > 0) return { text: `Знак \`~\` значит «поменяю на месте». Размер меняют на выключенном сервере${servers > 1 ? ', и Terraform остановит их все сразу' : ', на минуту он остановится'}. Поэтому такое делают в тихий час.` }
  const door = find(changes, 'aws_vpc_security_group_ingress_rule.web')
  if (door?.action === 'update') return { text: `Знак \`~\` значит «поменяю на месте»: правило сменится, серверы этого не заметят.${bench.code.port === '443' ? '' : ' Но покупатели приходят на `443`, и для них дверь закроется.'}` }
  return { text: 'Знак `+` значит «создам». Всё новое нарисовано пунктиром: в облаке этого ещё нет. План только показывает, строит `apply`.' }
}

/** Что вышло после apply. */
export function doneAdvice(before: Bench, after: Bench, changes: readonly Change[]): Advice {
  const db = find(changes, 'aws_db_instance.')
  if (db?.action === 'replace') return { tone: 'warn', text: `База создана заново и пуста${before.orders > 0 ? `: ${before.orders} заказов больше нет` : ''}. Terraform сделал ровно то, что было в плане. Поэтому план читают до \`yes\`, а базе в коде ставят \`prevent_destroy\`: с ним такой план просто не пройдёт.` }
  if (before.drift && !after.drift) return { tone: 'good', text: 'В облаке снова то, что в коде. Правка Ильи пропала, скажи ему об этом: иначе завтра он сделает её ещё раз.' }
  if (changes.length === 0) return { text: 'Делать было нечего: облако и так совпадало с текстом.' }
  if (changes.every((change) => change.action === 'delete')) return { text: 'Лишнее удалено, и файл состояния о нём забыл. За то, чего нет, облако денег не берёт.' }
  if (changes.every((change) => change.action === 'update')) return { text: 'Поменялось на месте: номера в файле состояния остались прежними, значит, это те же самые вещи.' }
  return { tone: 'good', text: `В облаке теперь то, что в тексте, а номера созданного Terraform записал в файл состояния.${db?.action === 'create' ? ' База поднялась пустой, заказы в неё залили из копии.' : ''}` }
}

export const GOAL_TEXT = {
  first: {
    ask: 'Включи базу, сделай серверов два и подними всё через `plan` и `apply`.',
    won: 'Сеть, два сервера и база поднялись из текста. Второй такой же набор — это тот же файл и ещё один `apply`.',
  },
  drift: {
    ask: 'Позови коллегу с ручной правкой, найди её в плане и реши, кто прав: код или облако.',
    won: 'Расхождение найдено и закрыто. `plan` запускают и просто так, по расписанию, чтобы такие правки не копились.',
  },
} as const
