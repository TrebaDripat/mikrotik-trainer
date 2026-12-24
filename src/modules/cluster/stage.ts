import { emptyCluster, kubeLaptop, MANIFESTS, shopCluster, tickMachine, type Cluster, type Deployment } from '@/core/cluster'
import type { Machine } from '@/core/shell'
import { run } from './hands'
import { podsOf, tagOf } from './look'
import { badShare, crowd } from './requests'

/** Готовые начала для заданий и вопросы к кластеру, из которых складываются условия и проверки. */

export const MINUTE = 60_000
/** Папка с манифестами: в ней открыт терминал. */
export const FOLDER = '/home/dev/shop-k8s'

/** config.yaml, в который добавили адрес оплаты: без него версия 1.5.0 не запускается. */
export const CONFIG_WITH_PAYMENT = MANIFESTS['config.yaml']!.replace('\ndata:\n', '\ndata:\n  PAYMENT_URL: "https://pay.example/v1"\n')

/** Работающий магазин и ноутбук с его манифестами. files заменяют или добавляют файлы. */
export const shopLaptop = (files: Record<string, string> = {}): Machine => kubeLaptop({ cluster: shopCluster(), files })
/** Пустой кластер: серверы и настройки есть, программ нет. */
export const emptyLaptop = (files: Record<string, string> = {}): Machine => kubeLaptop({ cluster: emptyCluster(), files })

/** Что успели сделать до ученика: набрать строки и подождать. Историю ввода не оставляем, в ней была бы разгадка. */
export function already(m: Machine, lines: string[], ms = 0): Machine {
  const done = lines.reduce((now, line) => {
    const { state, out, code } = run(now, line)
    if (code !== 0) throw new Error(`начало задания: ${line} -> ${out}`)
    return state
  }, m)
  return { ...tickMachine(done, ms), history: [], last: 0 }
}

export function kube(m: Machine): Cluster {
  if (!m.kube) throw new Error('на этом стенде нет кластера')
  return m.kube
}

export const api = (m: Machine): Deployment | undefined => kube(m).deployments.find((item) => item.name === 'api')
/** Имена копий api, которых никто не удаляет. */
export const names = (m: Machine): string[] => podsOf(kube(m), 'api').filter((pod) => pod.deletedAt === null).map((pod) => pod.name)
/** Копии api, которые принимают покупателей; tag - только этой версии. */
export const readyApi = (m: Machine, tag?: string): number => podsOf(kube(m), 'api').filter((pod) => pod.ready && pod.deletedAt === null && (tag === undefined || tagOf(pod.spec.image) === tag)).length
/** Хотя бы одну из прежних копий убрали. */
export const lostOne = ({ state, before }: { state: Machine; before: Machine }): boolean => names(before).some((name) => !names(state).includes(name))

/** Каталог открывается у каждого: спрашиваем много раз, потому что Service выбирает поды по очереди. */
export const catalogOpens = (m: Machine): boolean => badShare(kube(m)) === 0
/** Сколько разных подов отвечает покупателям. */
export const answering = (m: Machine): number => new Set(crowd(kube(m)).flatMap((visit) => (visit.status === 200 && visit.pod ? [visit.pod] : []))).size

/** Поправили кластер, а файл остался прежним: первый же apply вернёт поломку. */
export function staleFile(m: Machine, name: string, wrong: RegExp): string | null {
  const file = m.disk[`${FOLDER}/${name}`]
  return file?.kind === 'file' && wrong.test(file.text) ? `Кластер починен, а в \`${name}\` всё по-старому: первый же \`kubectl apply\` вернёт поломку. Поправь и файл.` : null
}
