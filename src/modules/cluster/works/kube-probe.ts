import { MANIFESTS } from '@/core/cluster'
import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { already, answering, api, catalogOpens, emptyLaptop, MINUTE, readyApi, staleFile } from '../stage'

/** Первый запуск в новом кластере: проверка готовности стучится не в тот порт. */
const start = (): Machine =>
  already(emptyLaptop({ 'api.yaml': MANIFESTS['api.yaml']!.replace(/( +)port: 8080\n/, '$1port: 80\n') }), ['kubectl apply -f api.yaml', 'kubectl apply -f web.yaml', 'kubectl apply -f service.yaml', 'kubectl apply -f ingress.yaml'], 12 * MINUTE)

export const work: FixDef<Machine> = {
  id: 'kube-probe',
  kind: 'fix',
  start,
  known: ['Магазин переезжает в новый кластер, это его первый запуск.', 'Поды `Running`, перезапусков нет.', 'Главная страница открывается, каталог нет.'],
  checks: [
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Покупателям отвечают все три копии', ok: (m) => readyApi(m) >= 3 && answering(m) >= 3 },
  ],
  careless: (m) =>
    api(m)?.template.container.readiness == null
      ? 'Проверка готовности убрана совсем. Теперь под считается готовым, едва запустившись, и при каждой выкатке первые покупатели будут натыкаться на ошибки. Верни её с верным адресом.'
      : staleFile(m, 'api.yaml', / port: 80\n/),
  hints: [
    '`0/1` значит, что под запущен, но не готов, а к неготовым покупателей не пускают. Кто решает, готов ли он? Посмотри `kubectl describe pod`.',
    'В событиях стоит `Readiness probe failed` и адрес, куда стучались. Сравни порт в нём с портом, который слушает программа: он в первой строке `kubectl logs`.',
    'Проверка ходит на порт 80, а программа слушает 8080. Поправь `port` в `api.yaml`, раздел `readinessProbe`, и сделай `kubectl apply -f api.yaml`.',
  ],
  debrief: {
    cause: 'Проверка готовности стучалась в порт 80, а программа слушает 8080. Программа жива и здорова, но на вопрос «готова ли ты?» по этому адресу ответить некому. Кластер решил, что ни одна копия не готова, и не пустил к ним никого.',
    path: [
      '`Running` вместе с `0/1` значит: программа запущена, проверка готовности не пройдена.',
      'Прочитай, что именно не прошло: `kubectl describe pod`, событие `Unhealthy`. `connection refused` — не тот порт, `statuscode: 404` — не тот путь.',
      'Узнай настоящий порт: `kubectl logs` и имя пода, первая строка журнала.',
      'Поправь `readinessProbe` в манифесте, отдай его кластеру и дождись `kubectl rollout status`.',
    ],
    prevent: 'Порту в `ports` дают имя, например `http`, и в проверке пишут `port: http` вместо числа. Тогда число стоит в одном месте, и разойтись ему не с чем.',
    lesson: 'probes',
  },
  solution: ['kubectl get pods', { write: '/home/dev/shop-k8s/api.yaml', text: MANIFESTS['api.yaml']! }, 'kubectl apply -f api.yaml', 'kubectl rollout status deployment/api'],
}
