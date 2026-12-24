import { DEV_LEVELS } from './devops/lessons'
import { trackInfo, type TrackId } from './tracks'

/**
 * Оглавление «Пути админа»: ступени и уроки по порядку. Сами уроки лежат в modules/path/lessons,
 * а здесь только то, что нужно всему приложению: названия, ссылки и счёт пройденного.
 * Оглавление второго направления стоит рядом, в devops/lessons.ts; внизу оба курса собраны вместе.
 */
export interface LessonInfo {
  id: string
  title: string
  /** Вопрос, на который отвечает урок. */
  question: string
  minutes: number
}

export interface LevelInfo {
  id: string
  number: number
  title: string
  /** Что ученик сможет сделать сам после этой ступени. */
  promise: string
  lessons: readonly LessonInfo[]
}

export const LEVELS = [
  {
    id: 'start',
    number: 1,
    title: 'Что такое сеть',
    promise: 'Посмотришь на любую сеть и скажешь, кто в ней кто и зачем он нужен.',
    lessons: [
      { id: 'network', title: 'Что такое сеть', question: 'Зачем соединять компьютеры и чем занят админ сети?', minutes: 5 },
      { id: 'devices', title: 'Свитч, роутер, точка доступа', question: 'Что за коробки висят в шкафу и что будет, если вынуть одну?', minutes: 6 },
      { id: 'layers', title: 'Пакет и слои', question: 'Почему письмо в сети кладут в три конверта сразу?', minutes: 7 },
      { id: 'speed', title: 'Скорость, задержка, потери', question: 'Почему тариф 100 Мбит/с, а файл качается на 12 МБ/с?', minutes: 6 },
      { id: 'mikrotik', title: 'MikroTik, RouterOS и WinBox', question: 'Что это за роутер и как в него войти первый раз?', minutes: 7 },
    ],
  },
  {
    id: 'wires',
    number: 2,
    title: 'Провода и свитч',
    promise: 'Обожмёшь кабель, прочитаешь лампочки и поймёшь, почему легла вся сеть от одного лишнего провода.',
    lessons: [
      { id: 'cable', title: 'Кабель и разъём', question: 'Почему из-за одной жилки гигабит превращается в сто мегабит?', minutes: 7 },
      { id: 'power-fiber', title: 'Питание по кабелю и оптика', question: 'Откуда берёт ток камера под потолком, к которой идёт один провод?', minutes: 6 },
      { id: 'mac-switch', title: 'MAC-адрес и память свитча', question: 'Как свитч узнаёт, в какой порт отдать посылку?', minutes: 7 },
      { id: 'loops', title: 'Петля и STP', question: 'Почему лишний кабель кладёт всю сеть за секунду?', minutes: 7 },
    ],
  },
  {
    id: 'address',
    number: 3,
    title: 'Адреса',
    promise: 'Посмотришь на адрес, маску и шлюз и сразу скажешь, будет ли это работать.',
    lessons: [
      { id: 'ip', title: 'IP-адрес, серый и белый', question: 'Почему у миллионов роутеров внутри один и тот же 192.168.88.1?', minutes: 7 },
      { id: 'mask', title: 'Маска подсети', question: 'Как устройство понимает, кто свой, а кто чужой?', minutes: 8 },
      { id: 'gateway', title: 'Шлюз', question: 'Кому отдать посылку, если адресата нет в своей сети?', minutes: 6 },
      { id: 'dhcp', title: 'DHCP', question: 'Кто раздаёт адреса и что будет, если он замолчит?', minutes: 7 },
      { id: 'arp', title: 'ARP', question: 'IP знаем, а в какой провод отдавать?', minutes: 6 },
      { id: 'address-plan', title: 'План адресов', question: 'Кому адрес нужен навсегда, а кому хватит временного?', minutes: 6 },
      { id: 'ipv6', title: 'IPv6 без паники', question: 'Зачем нужны адреса с буквами и пора ли их включать?', minutes: 5 },
    ],
  },
  {
    id: 'routes',
    number: 4,
    title: 'Маршруты',
    promise: 'Прочитаешь таблицу маршрутов и соединишь два офиса так, чтобы ответы тоже доходили.',
    lessons: [
      { id: 'route-table', title: 'Таблица маршрутов', question: 'По какому правилу роутер выбирает дорогу из нескольких?', minutes: 7 },
      { id: 'static-route', title: 'Маршрут между офисами', question: 'Почему туда пакет дошёл, а обратно нет?', minutes: 7 },
      { id: 'ttl-ping', title: 'Ping, TTL и Traceroute', question: 'Как узнать, на каком шаге пропал пакет?', minutes: 7 },
      { id: 'dynamic-routing', title: 'OSPF и BGP', question: 'Кто меняет маршруты в сети, где роутеров сотня?', minutes: 5 },
    ],
  },
  {
    id: 'services',
    number: 5,
    title: 'Службы и порты',
    promise: 'Расскажешь по шагам, что происходит между нажатием Enter и открытой страницей.',
    lessons: [
      { id: 'tcp-udp', title: 'TCP и UDP', question: 'Почему файл приходит целым, а в звонке пропадают слова?', minutes: 7 },
      { id: 'ports', title: 'Порты', question: 'Как один сервер отличает почту от сайта?', minutes: 6 },
      { id: 'dns', title: 'DNS', question: 'Почему интернет есть, а сайты не открываются?', minutes: 7 },
      { id: 'https', title: 'HTTPS и сертификаты', question: 'Что видит провайдер, когда ты открываешь банк?', minutes: 6 },
      { id: 'office-services', title: 'Домен, папки, принтеры', question: 'Почему рабочему компьютеру нельзя вписать DNS 8.8.8.8?', minutes: 7 },
      { id: 'open-site', title: 'Что происходит, когда открываешь сайт', question: 'Любимый вопрос на собеседовании: что было за эту секунду?', minutes: 8 },
    ],
  },
  {
    id: 'shield',
    number: 6,
    title: 'Интернет и защита',
    promise: 'Выпустишь офис в интернет, откроешь наружу только нужное и закроешь сам роутер.',
    lessons: [
      { id: 'isp-link', title: 'Как приходит интернет', question: 'Что спросить у провайдера и куда это вписать?', minutes: 6 },
      { id: 'nat', title: 'NAT', question: 'Как двадцать устройств сидят на одном белом адресе?', minutes: 7 },
      { id: 'port-forward', title: 'Проброс порта', question: 'Почему камера открывается дома, но не открывается с улицы?', minutes: 8 },
      { id: 'firewall', title: 'Firewall', question: 'Почему важно, какое правило стоит выше?', minutes: 8 },
      { id: 'connections', title: 'Состояния соединений', question: 'Как роутер отличает ответ от непрошеного гостя?', minutes: 7 },
      { id: 'lock-router', title: 'Закрыть роутер от чужих', question: 'Кто стучится в твой роутер через минуту после включения?', minutes: 8 },
      { id: 'attacks', title: 'Как ломают офисные сети', question: 'Откуда на самом деле приходит беда: из интернета или из-под стола?', minutes: 6 },
      { id: 'two-isps', title: 'Два провайдера', question: 'Как сделать, чтобы интернет не пропал вместе с провайдером?', minutes: 7 },
    ],
  },
  {
    id: 'wifi',
    number: 7,
    title: 'Wi-Fi',
    promise: 'Выберешь канал, повесишь точку туда, где она нужна, и объяснишь, почему «палки есть, а не работает».',
    lessons: [
      { id: 'radio', title: 'Частоты и каналы', question: 'Почему Wi-Fi тормозит вечером, когда соседи дома?', minutes: 7 },
      { id: 'signal', title: 'Сигнал, стены и помехи', question: 'Почему полная шкала Wi-Fi ничего не гарантирует?', minutes: 7 },
      { id: 'wifi-password', title: 'Пароль и шифрование', question: 'Чем WPA2 отличается от WPA3 и почему один пароль на всех плохо?', minutes: 6 },
      { id: 'many-aps', title: 'Несколько точек', question: 'Почему телефон держится за дальнюю точку, хотя стоит под ближней?', minutes: 7 },
    ],
  },
  {
    id: 'vlan',
    number: 8,
    title: 'VLAN',
    promise: 'Разделишь своих, гостей и камеры на одних и тех же проводах.',
    lessons: [
      { id: 'why-vlan', title: 'Зачем делить сеть', question: 'Что плохого в том, что все сидят в одной сети?', minutes: 6 },
      { id: 'tags', title: 'Access, trunk и метка', question: 'Как по одному кабелю идут две сети и не смешиваются?', minutes: 8 },
      { id: 'bridge-vlan', title: 'VLAN на мосту MikroTik', question: 'Почему галочку VLAN Filtering ставят последней?', minutes: 8 },
      { id: 'between-vlans', title: 'Кто кого видит', question: 'Почему после VLAN гости всё ещё открывают камеру?', minutes: 7 },
    ],
  },
  {
    id: 'vpn',
    number: 9,
    title: 'VPN',
    promise: 'Пустишь сотрудника из дома в офисную сеть, не открывая её всему интернету.',
    lessons: [
      { id: 'tunnel', title: 'Что такое туннель', question: 'Как серый адрес проезжает через интернет?', minutes: 7 },
      { id: 'which-vpn', title: 'Какой VPN выбрать', question: 'WireGuard, L2TP, OpenVPN: в чём разница для админа?', minutes: 7 },
      { id: 'remote-worker', title: 'Сотрудник из дома', question: 'Почему VPN подключился, а папка не открывается?', minutes: 8 },
      { id: 'site-to-site', title: 'Офис с офисом', question: 'Почему ping идёт, а большие файлы встают?', minutes: 7 },
    ],
  },
  {
    id: 'care',
    number: 10,
    title: 'Чтобы сеть жила',
    promise: 'Вернёшь сгоревший роутер к жизни за полчаса и узнаешь о поломке раньше, чем позвонят.',
    lessons: [
      { id: 'backup', title: 'Резервная копия', question: 'Роутер сгорел. Сколько времени офис просидит без интернета?', minutes: 7 },
      { id: 'updates', title: 'Обновления', question: 'Когда обновлять роутер и почему не в пятницу вечером?', minutes: 6 },
      { id: 'changes', title: 'Как менять настройки на работе', question: 'Как не отрезать себя от роутера, до которого ехать два часа?', minutes: 6 },
      { id: 'log-time', title: 'Журнал и часы', question: 'Что роутер помнит о прошлой ночи?', minutes: 6 },
      { id: 'monitoring', title: 'Мониторинг', question: 'Как узнать о поломке раньше пользователей?', minutes: 7 },
      { id: 'speed-limit', title: 'Кому сколько скорости', question: 'Почему один торрент портит звонки всему офису?', minutes: 7 },
      { id: 'docs', title: 'Схема, подписи и пароли', question: 'Что оставить тому, кто придёт после тебя?', minutes: 6 },
    ],
  },
  {
    id: 'hunt',
    number: 11,
    title: 'Поиск поломок',
    promise: 'Будешь искать причину по порядку, а не перезагружать всё подряд.',
    lessons: [
      { id: 'method', title: 'Метод', question: 'С чего начать, когда «ничего не работает»?', minutes: 7 },
      { id: 'tools', title: 'Инструменты', question: 'Чем смотреть: Ping, Torch, журнал или глаза?', minutes: 8 },
      { id: 'usual-faults', title: 'Частые поломки', question: 'Какие беды повторяются в каждом офисе?', minutes: 8 },
      { id: 'talk', title: 'Разговор с человеком', question: 'Что спросить по телефону, чтобы не бегать зря?', minutes: 6 },
    ],
  },
  {
    id: 'job',
    number: 12,
    title: 'Работа администратора',
    promise: 'Поймёшь, чего ждут от младшего админа, и сможешь показать, что умеешь.',
    lessons: [
      { id: 'admin-days', title: 'День, неделя, год', question: 'Чем админ занят, когда ничего не сломано?', minutes: 6 },
      { id: 'new-office', title: 'Новый офис с нуля', question: 'Пустая комната, двадцать человек, понедельник. С чего начать?', minutes: 9 },
      { id: 'around', title: 'Что рядом с сетью', question: 'Виртуальные машины, Linux, другие марки: что из этого спросят?', minutes: 6 },
      { id: 'home-lab', title: 'Домашняя лаборатория', question: 'Где ломать сеть, чтобы за это не уволили?', minutes: 6 },
      { id: 'next-steps', title: 'Что учить дальше', question: 'MTCNA, CCNA, Network+: что и когда сдавать?', minutes: 6 },
      { id: 'interview', title: 'Собеседование', question: 'Что спросят и как ответить простыми словами?', minutes: 10 },
    ],
  },
] as const satisfies readonly LevelInfo[]

type AnyLevel = (typeof LEVELS)[number] | (typeof DEV_LEVELS)[number]
export type LevelId = AnyLevel['id']
/** Урок любого направления: id в них не повторяются. */
export type LessonId = AnyLevel['lessons'][number]['id']

export interface LessonPlace extends LessonInfo {
  id: LessonId
  track: TrackId
  level: LevelInfo & { id: LevelId }
  /** Номер урока внутри ступени, с единицы. */
  place: number
}

/** Курс одного направления: ступени и все уроки подряд, как их проходят. */
export interface Course {
  levels: readonly (LevelInfo & { id: LevelId })[]
  lessons: readonly LessonPlace[]
}

const courseOf = (track: TrackId, levels: readonly AnyLevel[]): Course => ({
  levels,
  lessons: levels.flatMap((level) => level.lessons.map((lesson, index): LessonPlace => ({ ...lesson, track, level, place: index + 1 }))),
})

export const COURSES: Record<TrackId, Course> = { net: courseOf('net', LEVELS), devops: courseOf('devops', DEV_LEVELS) }

const BY_ID = new Map<string, LessonPlace>([...COURSES.net.lessons, ...COURSES.devops.lessons].map((lesson) => [lesson.id, lesson]))

export const lessonInfo = (id: LessonId): LessonPlace => BY_ID.get(id)!
export const isLessonId = (id: string): id is LessonId => BY_ID.has(id)
export const lessonHref = (id: LessonId) => `#/${trackInfo(lessonInfo(id).track).home}/${id}`
