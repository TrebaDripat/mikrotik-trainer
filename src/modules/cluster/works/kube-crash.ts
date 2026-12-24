import { MANIFESTS } from '@/core/cluster'
import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { already, api, catalogOpens, CONFIG_WITH_PAYMENT, FOLDER, MINUTE, readyApi, shopLaptop } from '../stage'

const ENV = `# мой ноутбук, api 1.5.0
DB_HOST=localhost
DB_PORT=5432
REDIS_URL=redis://localhost:6379/0
PAYMENT_URL=https://pay.example/v1
`

/** 1.5.0 ждёт PAYMENT_URL, а в ConfigMap её нет. Старые поды магазин не держат: прежний Deployment удалили. */
const start = (): Machine =>
  already(shopLaptop({ 'api.yaml': MANIFESTS['api.yaml']!.replace('api:1.4.2', 'api:1.5.0'), 'ilya.env': ENV }), ['kubectl delete deployment api', 'kubectl apply -f api.yaml'], 9 * MINUTE)

export const work: FixDef<Machine> = {
  id: 'kube-crash',
  kind: 'fix',
  start,
  known: ['Выкатывали 1.5.0: в ней появилась оплата прямо в каталоге.', 'Чтобы наверняка, Илья удалил старый `Deployment` и создал новый.', 'Настройки со своего ноутбука он положил рядом, в `ilya.env`.'],
  checks: [
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Работают все три копии', ok: (m) => readyApi(m) >= 3 && readyApi(m) >= (api(m)?.replicas ?? 0) },
  ],
  careless: (m) => (readyApi(m, '1.4.1') + readyApi(m, '1.4.2') > 0 ? 'Магазин ожил на старой версии, и начинать с этого правильно. Но причина на месте: следующая выкатка 1.5.0 упадёт так же. Узнай, чего ей не хватает.' : null),
  hints: [
    '`CrashLoopBackOff` — не причина, а пауза перед новой попыткой. Причину программа написала перед падением: `kubectl logs --previous` и имя пода.',
    'Последняя строка ошибки: `KeyError: \'PAYMENT_URL\'`. Программе не дали переменную. Откуда под берёт переменные, видно в `api.yaml`, раздел `envFrom`.',
    'В `config.yaml` нет строки `PAYMENT_URL`. Возьми значение из `ilya.env`, допиши под `data:` через `nano config.yaml`, потом `kubectl apply -f config.yaml` и `kubectl rollout restart deployment/api`.',
  ],
  debrief: {
    cause: 'Версии 1.5.0 нужна переменная `PAYMENT_URL`. На ноутбуке Ильи она есть, а в `ConfigMap` кластера её не добавили. Программа запускалась, не находила переменную и падала. А старых копий, которые держали бы магазин, уже не было: они ушли вместе с удалённым `Deployment`.',
    path: [
      'Посмотри, что с подами: `kubectl get pods`. `CrashLoopBackOff` и растущие `RESTARTS` значат, что программа запускается и падает сама.',
      'Прочитай журнал прошлой попытки: `kubectl logs --previous` и имя пода. В ошибке Python важна последняя строка.',
      'Найди, откуда под берёт настройки: раздел `envFrom` в `api.yaml`. Он ведёт в `ConfigMap` с именем `api-config`.',
      'Допиши недостающее в `config.yaml`, отдай файл кластеру и перезапусти поды: переменные программа читает один раз, при старте.',
    ],
    prevent: 'Новую настройку добавляют в `ConfigMap` раньше, чем выкатывают версию, которой она нужна. И не удаляют `Deployment` «чтобы наверняка»: при обычном обновлении старые копии остались бы работать, и покупатели ничего бы не заметили.',
    lesson: 'kube-config',
  },
  solution: [
    'kubectl get pods',
    'cat ilya.env',
    { write: `${FOLDER}/config.yaml`, text: CONFIG_WITH_PAYMENT },
    'kubectl apply -f config.yaml',
    'kubectl rollout restart deployment/api',
    'kubectl rollout status deployment/api',
  ],
}
