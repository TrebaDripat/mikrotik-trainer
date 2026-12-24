/** Кто кого найдёт по имени: справочная работает только в сетях, которые завели сами. */
export type Box = 'web' | 'api' | 'db'
export const BOXES: readonly Box[] = ['web', 'api', 'db']
/** Имя, которое называет контейнер: сосед или localhost. */
export type Name = Box | 'localhost'

export interface Net {
  name: string
  /** Есть ли в сети справочная. */
  names: boolean
  /** Кто здесь живёт и под каким адресом. */
  hosts: Partial<Record<Box, string>>
}

export type PlanId = 'default' | 'own' | 'split'
export const PLANS: readonly { id: PlanId; title: string; nets: readonly Net[] }[] = [
  { id: 'default', title: 'Сеть по умолчанию', nets: [{ name: 'bridge', names: false, hosts: { web: '172.17.0.2', api: '172.17.0.3', db: '172.17.0.4' } }] },
  { id: 'own', title: 'Своя сеть', nets: [{ name: 'shop', names: true, hosts: { web: '172.18.0.2', api: '172.18.0.3', db: '172.18.0.4' } }] },
  {
    id: 'split',
    title: 'Две сети',
    nets: [
      { name: 'front', names: true, hosts: { web: '172.18.0.2', api: '172.18.0.3' } },
      { name: 'back', names: true, hosts: { api: '172.19.0.2', db: '172.19.0.3' } },
    ],
  },
]
export const netsOf = (plan: PlanId): readonly Net[] => PLANS.find(({ id }) => id === plan)!.nets

export interface Answer {
  /** found - нашёлся, self - попал на самого себя, nameless - сеть не знает имён, apart - общей сети нет. */
  kind: 'found' | 'self' | 'nameless' | 'apart'
  command: string
  /** Ответ терминала. null - пустая строка и код выхода 2. */
  line: string | null
  say: string
}

/** Контейнер from называет имя: что ему ответят. */
export function ask(plan: PlanId, from: Box, name: Name): Answer {
  if (name === 'localhost')
    return {
      kind: 'self',
      // getent на localhost ответил бы адресом IPv6 и только запутал: файл имён показывает то же честнее.
      command: `docker exec ${from} grep 127 /etc/hosts`,
      line: '127.0.0.1\tlocalhost',
      say: `Для контейнера \`${from}\` имя \`localhost\` — это он сам. У каждого соседа \`localhost\` свой, поэтому друг друга так не находят.`,
    }
  const command = `docker exec ${from} getent hosts ${name}`
  const shared = netsOf(plan).find(({ hosts }) => hosts[from] && hosts[name])
  if (!shared) return { kind: 'apart', command, line: null, say: `Общей сети у \`${from}\` и \`${name}\` нет: ни имени, ни дороги. Так базу прячут от витрины. Взломали витрину, а до базы ещё идти через \`api\`.` }
  const ip = shared.hosts[name]!
  if (!shared.names) return { kind: 'nameless', command, line: null, say: `Справочной в этой сети нет, и на имя \`${name}\` никто не отзовётся. По адресу ${ip} сосед ответил бы, но после пересоздания адрес может стать другим.` }
  return {
    kind: 'found',
    command,
    line: `${ip.padEnd(15)} ${name}`,
    say: plan === 'split' ? `Оба живут в сети \`${shared.name}\`, поэтому справочная назвала адрес: ${ip}.` : `Справочная Docker назвала адрес: ${ip}. Пересоздашь \`${name}\`, адрес может смениться, а имя в настройках останется верным.`,
  }
}
