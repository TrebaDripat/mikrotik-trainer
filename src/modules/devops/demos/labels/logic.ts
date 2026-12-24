/** Service узнаёт поды по меткам: кто подошёл под селектор, тот и получает запросы. */
export const APPS = ['api', 'web', 'apii'] as const
export type App = (typeof APPS)[number]
export const VERSIONS = ['1.4.2', '1.5.0'] as const
export type Version = (typeof VERSIONS)[number]

export interface Pod {
  name: string
  ip: string
  /** Какая программа внутри на самом деле. Service этого не знает и верит метке. */
  inside: 'api' | 'web'
  app: App
  version: Version
}
export interface Selector {
  app: App
  /** null - строки version в селекторе нет. */
  version: Version | null
}

export const PODS: readonly Pod[] = [
  { name: 'api-6d5f9c7b48-8xk2p', ip: '10.244.1.14', inside: 'api', app: 'api', version: '1.4.2' },
  { name: 'api-6d5f9c7b48-q7m5z', ip: '10.244.2.9', inside: 'api', app: 'api', version: '1.4.2' },
  { name: 'api-5c8d7b9f64-n4x8h', ip: '10.244.2.11', inside: 'api', app: 'api', version: '1.5.0' },
  { name: 'web-7f9c6d5b84-t2r6w', ip: '10.244.1.15', inside: 'web', app: 'web', version: '1.4.2' },
]

export const matches = ({ app, version }: Selector, pod: Pod) => pod.app === app && (version === null || pod.version === version)
export const relabel = (pods: readonly Pod[], name: string, app: App): Pod[] => pods.map((pod) => (pod.name === name ? { ...pod, app } : pod))

/** Поды с чужой меткой app: прежний Deployment их больше не считает своими. */
export const strays = (pods: readonly Pod[]) => pods.filter((pod) => pod.app !== pod.inside)

const EVERY = ['', '', 'второй', 'третий', 'четвёртый']

export function told(selector: Selector, pods: readonly Pod[]): string {
  const label = `\`app: ${selector.app}\``
  const got = pods.filter((pod) => matches(selector, pod))
  const wrong = got.filter((pod) => pod.inside === 'web').length
  const fresh = got.filter((pod) => pod.version === '1.5.0').length
  if (got.length === 0) return 'Такому селектору не подошёл никто. Ошибки не будет: Service на месте, просто список адресов пуст, и покупатель видит `503`.'
  if (wrong === got.length) return 'Service нашёл `web` и шлёт запросы ему на порт 8080. Там никто не слушает: nginx ждёт на 80. Метке верят на слово, внутрь пода никто не заглядывает.'
  if (wrong > 0) return `Селектор зацепил и \`web\`, теперь тот получает запросы для \`api\`. Отвечать на них некому: стучатся в 8080, а nginx ждёт на 80. Ошибкой кончится примерно каждый ${EVERY[got.length]} запрос.`
  if (selector.version === '1.5.0') return 'Людей обслуживает только новая версия. Поменялась одна строка в Service, а поды никто не трогал. Так переключают две сцены, blue/green.'
  if (selector.version === '1.4.2') return 'Новая версия запущена, но запросов не получает. Её можно спокойно проверить изнутри, пока людей держат старые копии.'
  if (fresh > 0 && fresh < got.length) return `Подошли все копии с меткой ${label}, и старые, и новая: запросы делятся между ними. Имена и адреса подов Service не важны.`
  return `Запросы получают только те, на ком висит ${label}. Остальные работают, но покупателей не видят.`
}

export const STRAY = 'Под с чужой меткой его Deployment своим больше не считает и ставит вместо него новый. Так больную копию убирают из раздачи, чтобы спокойно её изучить.'
