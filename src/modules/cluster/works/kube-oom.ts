import { MANIFESTS } from '@/core/cluster'
import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { podsOf } from '../look'
import { already, api, catalogOpens, FOLDER, kube, MINUTE, readyApi, shopLaptop, staleFile } from '../stage'

/** Столько памяти api набирает в обычный день, МиБ. С меньшим пределом её снова убьют, пусть и не сразу. */
const NEEDS = 160
const limit = (m: Machine) => api(m)?.template.container.limits.mem

/** Предел памяти урезали: программа понемногу набирает своё, упирается в него, и ядро её убивает. */
const start = (): Machine => already(shopLaptop({ 'api.yaml': MANIFESTS['api.yaml']!.replace('memory: 256Mi', 'memory: 128Mi') }), ['kubectl apply -f api.yaml', 'kubectl rollout status deployment/api'], 23 * MINUTE)

export const work: FixDef<Machine> = {
  id: 'kube-oom',
  kind: 'fix',
  start,
  known: ['Перезапускаются все копии, каждая раз в несколько минут.', 'Версия та же, что и месяц назад: 1.4.2.', 'Сегодня утром всем программам в кластере «урезали аппетит», чтобы уместить побольше.'],
  checks: [
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Работают все три копии', ok: (m) => readyApi(m) >= 3 },
    { text: 'Копии живут подолгу и не перезапускаются', ok: (m) => (limit(m) ?? Infinity) >= NEEDS && podsOf(kube(m), 'api').every((pod) => pod.deletedAt !== null || pod.restarts === 0) },
  ],
  careless: (m) => (limit(m) == null ? 'Предел памяти снят совсем. Если в программе появится утечка, она съест память всего сервера и утянет за собой соседей. Поставь предел с запасом.' : staleFile(m, 'api.yaml', /limits:\s+memory: 1[0-4]\dMi/)),
  hints: [
    'Журнал обрывается на полуслове: программа не упала сама, её убили. Кто и за что, знает кластер: `kubectl describe pod`, раздел `Last State`.',
    '`OOMKilled` и код 137: программа взяла больше памяти, чем ей разрешили. Сравни `Limits` из `describe` с тем, сколько она ест: `kubectl top pods`.',
    'Предел `128Mi` мал, в обычный день ей нужно около `155Mi`. Верни в `api.yaml` в разделе `limits` строку `memory: 256Mi` и сделай `kubectl apply -f api.yaml`.',
  ],
  debrief: {
    cause: 'Предел памяти уменьшили до `128Mi`. Сразу после запуска программа в него помещается, но понемногу набирает кэш и минут через пять упирается. За лишний процессор ядро только притормаживает, а за лишнюю память убивает сразу и без предупреждения. Поэтому в журнале нет ни слова.',
    path: [
      'Посмотри на `RESTARTS` в `kubectl get pods`: число растёт, а между перезапусками проходят минуты.',
      'Спроси, чем кончился прошлый запуск: `kubectl describe pod`, раздел `Last State`. `Reason: OOMKilled` и `Exit Code: 137` и есть ответ.',
      'Сравни предел в `Limits` и настоящий расход: `kubectl top pods`.',
      'Подними предел в манифесте и отдай его кластеру. Новые поды встанут уже с ним.',
    ],
    prevent: 'Предел памяти ставят по наблюдениям: берут расход в час пик и добавляют половину сверху. Если памяти не хватает снова и снова, ищут утечку, а не поднимают предел без конца.',
    lesson: 'limits',
  },
  solution: ['kubectl get pods', { write: `${FOLDER}/api.yaml`, text: MANIFESTS['api.yaml']! }, 'kubectl apply -f api.yaml', 'kubectl rollout status deployment/api'],
}
