import { MAC, PLAN } from '@/shared/net/plan'
import { FOREIGN_MAC, type Parcel, type RouterPage, type Scenario } from './types'

const laptop = { ip: PLAN.laptopAddress }
const outer = { ip: PLAN.wanAddress }
const site = { ip: PLAN.siteAddress }

const ask = (from: Parcel['from'], to: Parcel['to'], ttl: number): Parcel => ({ name: 'Ping', from, to, inside: 'Ты там?', ttl })
const reply = (from: Parcel['from'], to: Parcel['to'], ttl: number): Parcel => ({ name: 'Ответ на ping', from, to, inside: 'Я тут', ttl })

const notebook = (filled: boolean, mark?: RouterPage['mark']): RouterPage => ({
  title: 'Тетрадь: кто спрашивал',
  tab: 'Connections',
  mark,
  rows: filled
    ? [
        { label: 'кто', value: laptop.ip },
        { label: 'кого', value: site.ip },
        { label: 'виден как', value: outer.ip },
      ]
    : [],
})

export const ping: Scenario = {
  id: 'ping',
  label: 'Ping и TTL',
  question: 'Как узнать, дошёл ли пакет и где он пропал',
  lesson: 'ttl-ping',
  intro: {
    what: 'Ping — самый короткий разговор в сети: «ты там?» — «я тут». TTL — запас прыжков на посылке: каждый роутер отнимает единицу.',
    why: 'Одним ping видно, жив ли адрес и сколько времени идёт дорога. А запас прыжков не даёт заблудившейся посылке кружить вечно.',
    without: 'Без TTL одна ошибка в маршрутах — и посылки бегали бы между двумя роутерами по кругу, пока не забьют канал.',
  },
  actors: ['laptop', 'router', 'provider', 'site'],
  steps: [
    {
      id: 'ask',
      title: 'Ноутбук спрашивает сайт: ты там?',
      path: ['laptop', 'router'],
      parcel: ask({ ...laptop, mac: MAC.laptop }, { ...site, mac: MAC.routerLan }, 128),
      plain: [
        'Портов на этой посылке нет: ping разговаривает не с программой, а с самим устройством. Его протокол зовут ICMP.',
        'Windows кладёт запас в 128 прыжков, телефоны и маки обычно 64. До любого места в интернете хватает двадцати-тридцати.',
      ],
      winbox: { path: 'Tools > Ping', note: 'Тот же вопрос, но от имени роутера. Удобно, чтобы понять, у кого сломано: у роутера или у ноутбука.' },
      page: notebook(false),
    },
    {
      id: 'minus-one',
      title: 'Роутер отнимает от запаса единицу',
      path: ['router'],
      continues: 'ask',
      parcel: ask({ ...outer, mac: MAC.laptop }, { ...site, mac: MAC.routerLan }, 127),
      plain: [
        'Каждый роутер на пути обязан вычесть единицу. Было 128, стало 127.',
        'Заодно он подменил серый адрес на белый, как в любом выходе в интернет.',
      ],
      notes: { fromIp: 'Белый адрес роутера', fromMac: 'Старый, сменится на выходе', toMac: 'Старый, сменится на выходе' },
      winbox: { path: 'IP > Firewall, вкладка Connections', note: 'Ping тоже попадает в таблицу соединений, протокол там icmp.' },
      page: notebook(true, 'written'),
    },
    {
      id: 'at-site',
      title: 'Ещё несколько роутеров, и сайт на месте',
      path: ['router', 'provider', 'site'],
      continues: 'minus-one',
      parcel: ask({ ...outer, mac: FOREIGN_MAC }, { ...site, mac: FOREIGN_MAC }, 119),
      plain: [
        'За провайдером посылка прошла ещё восемь роутеров, и запас стал 119.',
        'Если бы он дошёл до нуля, посылку выбросили бы, а отправителю послали записку «время жизни вышло».',
      ],
      winbox: { path: 'Tools > Traceroute', note: 'Показывает эти роутеры по одному: нарочно отправляет посылки с запасом 1, 2, 3 и собирает записки.' },
      page: notebook(true),
    },
    {
      id: 'reply',
      title: 'Сайт отвечает: я тут',
      path: ['site', 'provider', 'router'],
      parcel: reply({ ...site, mac: MAC.isp }, { ...outer, mac: MAC.routerWan }, 56),
      plain: [
        'У ответа запас свой: сайт положил 64, и по дороге назад истратилось восемь.',
        'Поэтому в ответе ping число TTL не то, с которого начинал ноутбук. Это не ошибка.',
      ],
      winbox: { path: 'Tools > Ping', note: 'Колонка TTL — остаток запаса у ответа. Резко изменился — дорога стала другой.' },
      page: notebook(true),
    },
    {
      id: 'find',
      title: 'Роутер находит, кто спрашивал',
      path: ['router'],
      continues: 'reply',
      parcel: reply({ ...site, mac: MAC.isp }, { ...laptop, mac: MAC.routerWan }, 55),
      plain: ['По тетради видно, что спрашивал ноутбук: роутер возвращает его адрес и отнимает ещё единицу.'],
      notes: { toIp: 'Ноутбук, адрес из тетради', fromMac: 'Старый, сменится на выходе', toMac: 'Старый, сменится на выходе' },
      winbox: { path: 'IP > Firewall, вкладка NAT', note: 'Отдельного правила для ответа нет: хватает записи о том, кто начал.' },
      page: notebook(true, 'found'),
    },
    {
      id: 'home',
      title: 'Ответ вернулся, и ноутбук засёк время',
      path: ['router', 'laptop'],
      continues: 'find',
      parcel: reply({ ...site, mac: MAC.routerLan }, { ...laptop, mac: MAC.laptop }, 55),
      plain: [
        '24 мс туда и обратно — это задержка. До соседа в офисе она меньше миллисекунды, до другого материка больше сотни.',
        'Нет ответа — ещё не значит, что адрес мёртвый: многие нарочно не отвечают на ping.',
      ],
      winbox: { path: 'Tools > Ping', note: 'Status пустой — ответ пришёл. timeout — тишина. no route to host — у роутера самого нет дороги.' },
      page: notebook(true),
      laptop: { knows: { label: 'ответ за', value: '24 мс' } },
    },
    {
      id: 'short',
      title: 'А теперь посылка с запасом в один прыжок',
      path: ['laptop', 'router'],
      parcel: { name: 'Ping, запас 1', from: { ...laptop, mac: MAC.laptop }, to: { ...site, mac: MAC.routerLan }, inside: 'Ты там? Дальше первого роутера не везти', ttl: 1 },
      stamp: { text: 'запас вышел', tone: 'bad' },
      plain: [
        'Роутер отнял единицу, получил ноль и выбросил посылку.',
        'На этом построен Traceroute: он нарочно шлёт посылки, которые не доедут, чтобы узнать, кто их выбросил.',
      ],
      winbox: { path: 'Tools > Traceroute', note: 'Отсюда список начинается сразу с провайдера: спрашивает сам роутер. Твой роутер будет первой строкой, если запустить tracert на ноутбуке.' },
      page: notebook(false),
    },
    {
      id: 'expired',
      title: 'Роутер пишет записку: время жизни вышло',
      path: ['router', 'laptop'],
      parcel: { name: 'Записка ICMP', from: { ip: PLAN.lanGateway, mac: MAC.routerLan }, to: { ...laptop, mac: MAC.laptop }, inside: 'Выбросил твою посылку: кончился запас прыжков', ttl: 64 },
      plain: [
        'В «От кого» стоит адрес самого роутера. Так ноутбук узнал, кто первый на дороге.',
        'Следующая посылка поедет с запасом 2 и расскажет о втором роутере.',
      ],
      winbox: { path: 'Tools > Traceroute', note: 'Молчит узел посередине, а конец отвечает — не поломка: он просто не пишет записок.' },
      page: notebook(false),
      laptop: { knows: { label: 'первый', value: PLAN.lanGateway } },
    },
  ],
}
