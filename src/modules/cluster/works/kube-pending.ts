import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { already, api, catalogOpens, MINUTE, readyApi, shopLaptop, staleFile } from '../stage'

/** Вчера каждой копии забронировали полтора ядра, а сегодня попросили шесть копий: столько ядер в кластере нет. */
const start = (): Machine =>
  already(
    already(shopLaptop(), ["sed -i 's/cpu: 100m/cpu: 1500m/' api.yaml", 'kubectl apply -f api.yaml', 'kubectl rollout status deployment/api'], 30 * MINUTE),
    ["sed -i 's/replicas: 3/replicas: 6/' api.yaml", 'kubectl apply -f api.yaml', 'покупатели 150'],
    40 * MINUTE,
  )

export const work: FixDef<Machine> = {
  id: 'kube-pending',
  kind: 'fix',
  start,
  known: ['Вчера в `api.yaml` подняли число копий с трёх до шести и «дали каждой побольше процессора».', 'Каталог открывается, но медленно.', 'Новых серверов до акции не будет, обходимся этими.'],
  checks: [
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Работают все шесть копий', ok: (m) => readyApi(m) >= 6 && readyApi(m) >= (api(m)?.replicas ?? 0) },
  ],
  careless: (m) =>
    api(m)?.template.container.requests.cpu == null
      ? 'Бронь процессора убрана совсем. Теперь планировщик расставляет копии вслепую, и на одном сервере их может собраться больше, чем он потянет. Верни разумное число.'
      : staleFile(m, 'api.yaml', /cpu: (1500m|1\.5|[1-9]\d{3}m)/),
  hints: [
    'Просили шесть копий, а работают прежние. Посмотри, в каком состоянии новые: `kubectl get pods`.',
    '`Pending`: под создан, но сервера ему не нашли. Почему, написано в последних строках `kubectl describe pod`.',
    '`Insufficient cpu`: каждая копия бронирует `1500m`, полтора ядра, а на сервере их два. Ест она меньше `200m`, это видно в `kubectl top pods`. Поставь в `api.yaml` `cpu: 200m` и отдай файл кластеру.',
  ],
  debrief: {
    cause: 'В `api.yaml` каждой копии забронировали полтора ядра: `requests: cpu: 1500m`. На сервере с двумя ядрами помещается одна такая копия, а серверов три. Четвёртой, пятой и шестой места не нашлось, и они повисли в `Pending`. При этом серверы почти простаивали: бронь занимает место, даже если программа спит.',
    path: [
      'Сравни просьбу и действительность: `kubectl get deploy`. В `READY` написано `3/6`.',
      'Найди тех, кто ждёт: `kubectl get pods`, состояние `Pending`.',
      'Прочитай, чего не хватило: `kubectl describe pod`, событие `FailedScheduling`. Там `Insufficient cpu` или `Insufficient memory`.',
      'Посмотри, сколько программа ест на самом деле: `kubectl top pods`. И забронируй немного больше, а не в десять раз.',
    ],
    prevent: 'Число для `requests` берут из `kubectl top pods` в час пик, а не с потолка. И после правки ждут `kubectl rollout status`: он бы сразу сказал, что трёх копий не хватает.',
    lesson: 'limits',
  },
  solution: ['kubectl get pods', "sed -i 's/cpu: 1500m/cpu: 200m/' api.yaml", 'kubectl apply -f api.yaml', 'kubectl rollout status deployment/api'],
}
