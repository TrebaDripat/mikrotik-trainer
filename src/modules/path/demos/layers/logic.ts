import { MAC, PLAN } from '@/shared/net/plan'

/** Письмо в конвертах: что на нём написано на каждом шаге дороги от ноутбука до сайта. */
export type LayerId = 'data' | 'port' | 'ip' | 'mac'

export interface Layer {
  id: LayerId
  name: string
  from?: string
  to?: string
  /** Кто читает эту надпись по дороге и зачем. */
  reads: string
}

export interface Stage {
  place: 'Ноутбук' | 'Роутер' | 'Сайт'
  button: string
  told: string
  /** Снаружи внутрь. */
  layers: Layer[]
  /** Какой конверт только что надели. */
  fresh?: LayerId
}

export const data: Layer = { id: 'data', name: 'Данные', reads: `Читает только программа на сайте. На HTTPS они ещё и зашифрованы, по дороге текст не прочитать.` }
const port: Layer = { id: 'port', name: 'Порты, TCP', from: 'порт 51514', to: 'порт 443', reads: 'Читает компьютер получателя: 443 — значит, отдать программе сайта. По 51514 ответ найдёт нужную вкладку браузера. Роутер порты тоже видит и пользуется ими для NAT и Firewall.' }
const ip = (from: string): Layer => ({ id: 'ip', name: 'IP', from, to: PLAN.siteAddress, reads: 'Читает каждый роутер на дороге: по адресу «кому» он выбирает, куда отправить дальше. Свитчу этот конверт не нужен.' })
const mac = (from: string, to: string): Layer => ({ id: 'mac', name: 'Кадр, MAC', from, to, reads: 'Читают свитч и сетевая карта соседа. Действует только на одном участке: до ближайшего роутера. Дальше будет новый.' })

const atHome = ip(PLAN.laptopAddress)
/** После NAT отправителем стал белый адрес роутера. */
const outside = ip(PLAN.wanAddress)

export const STAGES: readonly Stage[] = [
  { place: 'Ноутбук', button: 'Надеть конверт с портами', told: `Браузер написал записку: «Открой ${PLAN.siteName}». Кому её нести, на ней не сказано.`, layers: [data], fresh: 'data' },
  { place: 'Ноутбук', button: 'Надеть конверт с IP', told: 'Первый конверт говорит, какой программе отдать: 443 — это сайт. Но на каком компьютере эта программа, ещё неизвестно.', layers: [port, data], fresh: 'port' },
  { place: 'Ноутбук', button: 'Надеть конверт с MAC', told: 'Второй конверт называет компьютер на другом конце. Он поедет до самого сайта. Остался вопрос, кому отдать прямо сейчас, в этот провод.', layers: [atHome, port, data], fresh: 'ip' },
  { place: 'Ноутбук', button: 'Отправить в роутер', told: 'Внешний конверт адресован не сайту, а соседу: роутеру. Сайт далеко, его MAC ноутбук не знает и знать не должен.', layers: [mac(MAC.laptop, MAC.routerLan), atHome, port, data], fresh: 'mac' },
  { place: 'Роутер', button: 'Довезти до сайта', told: 'Роутер снял внешний конверт, прочитал IP сайта и надел новый: от себя к роутеру провайдера. Заодно NAT заменил серый адрес ноутбука на белый. Записку внутри он не трогал.', layers: [mac(MAC.routerWan, MAC.isp), outside, port, data], fresh: 'mac' },
  { place: 'Сайт', button: 'Начать заново', told: 'По дороге внешний конверт сменили ещё много раз. На сайте сняли все три: MAC мой, IP мой, порт 443 — отдать программе сайта. Осталась та же записка, что написал браузер.', layers: [data], fresh: 'data' },
]

/** Чем внешний конверт на роутере отличается от того, что пришёл. */
export const changed = (before: Stage, after: Stage): LayerId[] =>
  after.layers.filter((layer) => {
    const old = before.layers.find((one) => one.id === layer.id)
    return !old || old.from !== layer.from || old.to !== layer.to
  }).map((layer) => layer.id)
