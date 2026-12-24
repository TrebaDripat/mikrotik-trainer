import { MANIFESTS } from '@/core/cluster'
import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { already, api, catalogOpens, CONFIG_WITH_PAYMENT, MINUTE, readyApi, shopLaptop, staleFile } from '../stage'

/** Час назад попросили тег, которого в реестре нет: новый под застрял, старые держат магазин. */
const start = (): Machine =>
  already(
    shopLaptop({ 'api.yaml': MANIFESTS['api.yaml']!.replace('api:1.4.2', 'api:v1.5.0'), 'config.yaml': CONFIG_WITH_PAYMENT }),
    ['kubectl apply -f config.yaml', 'kubectl apply -f api.yaml'],
    60 * MINUTE,
  )

export const work: FixDef<Machine> = {
  id: 'kube-image',
  kind: 'fix',
  start,
  known: ['Илья отдал кластеру файл `api.yaml`, в ответ пришло `configured`.', 'Магазин работает, никто не жалуется.', 'Внизу страницы по-прежнему написано «версия 1.4.2».'],
  checks: [
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Покупателям отвечает версия 1.5.0', ok: (m) => readyApi(m, '1.5.0') > 0 && readyApi(m) === readyApi(m, '1.5.0') },
    { text: 'Работают все три копии', ok: (m) => readyApi(m) >= 3 && readyApi(m) >= (api(m)?.replicas ?? 0) },
  ],
  careless: (m) => staleFile(m, 'api.yaml', /api:v1\.5\.0/),
  hints: [
    'Ошибок нет, потому что покупателям отвечают старые поды. Посмотри, появились ли новые: `kubectl get pods`.',
    'Один под стоит в `ImagePullBackOff`: сервер не может скачать образ. Какой именно и почему, написано в конце `kubectl describe pod`, в разделе `Events`.',
    'В реестре нет тега `v1.5.0`, там лежит `1.5.0`, без буквы. Открой `nano api.yaml`, поправь `image` и сделай `kubectl apply -f api.yaml`.',
  ],
  debrief: {
    cause: 'В теге образа лишняя буква: просили `api:v1.5.0`, а в реестре лежит `api:1.5.0`. Новый под не смог скачать образ и застрял. Старые поды кластер не убирает, пока новые не готовы, поэтому магазин работал, но на прошлой версии. Ответ `configured` значил только, что просьба принята.',
    path: [
      'Сравни просьбу и действительность: `kubectl get deploy`. `READY` в порядке, а в `UP-TO-DATE` единица: выкатка не дошла до конца.',
      'Найди застрявший под: `kubectl get pods`. `ImagePullBackOff` значит, что образ не скачивается.',
      'Прочитай причину: `kubectl describe pod`, последние строки. `not found` — неверный тег, `401 Unauthorized` — нет доступа к реестру.',
      'Поправь тег в файле, отдай его кластеру и дождись конца: `kubectl rollout status deployment/api`.',
    ],
    prevent: 'Пусть конвейер после `apply` ждёт `kubectl rollout status`: если за десять минут выкатка не сдвинулась, команда вернёт ошибку, и об этом узнают сразу. А тег подставляет сборка, руками его не набирают.',
    lesson: 'kube-rollout',
  },
  solution: ['kubectl get pods', "sed -i 's/api:v1.5.0/api:1.5.0/' api.yaml", 'kubectl apply -f api.yaml', 'kubectl rollout status deployment/api'],
}
