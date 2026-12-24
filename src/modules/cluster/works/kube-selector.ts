import type { Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { already, answering, catalogOpens, MINUTE, shopLaptop, staleFile } from '../stage'

/** Вчера в service.yaml переименовали метку, а на подах она осталась прежней. */
const start = (): Machine => already(shopLaptop(), ["sed -i 's/app: api/app: shop-api/' service.yaml", 'kubectl apply -f service.yaml'], 25 * MINUTE)

export const work: FixDef<Machine> = {
  id: 'kube-selector',
  kind: 'fix',
  start,
  known: ['Все поды `Running`, `1/1`, перезапусков нет.', 'Новых версий не выкатывали.', 'Полчаса назад в папке с манифестами «навели порядок в именах».'],
  checks: [
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Покупателям отвечают все три копии', ok: (m) => answering(m) >= 3 },
  ],
  careless: (m) => staleFile(m, 'service.yaml', /app: shop-api/),
  hints: [
    'Поды живы, значит, запрос до них не доходит. Пройди его дорогу: вход, `Service`, под. На картинке видно, где он останавливается.',
    'Спроси, кого нашёл `Service`: `kubectl get endpointslices`. Потом сравни, кого он ищет, `kubectl describe service api`, и что написано на подах, `kubectl get pods --show-labels`.',
    '`Service` ищет `app=shop-api`, а на подах стоит `app=api`. Верни метку в `service.yaml` и отдай файл кластеру: `kubectl apply -f service.yaml`.',
  ],
  debrief: {
    cause: 'В `service.yaml` метку в `selector` переименовали в `app: shop-api`, а на подах осталось `app: api`. `Service` честно искал поды с новой меткой и не нашёл ни одного. Ошибкой кластер это не считает, поэтому никто ничего не заметил, кроме покупателей.',
    path: [
      '503 при живых подах значит, что запрос до них не доходит. Первая проверка: `kubectl get endpointslices`.',
      'В `ENDPOINTS` вместо адресов `<unset>`: `Service` никого не нашёл. Посмотри, кого он ищет: `kubectl describe service api`, строка `Selector`.',
      'Посмотри, что написано на подах: `kubectl get pods --show-labels`.',
      'Не совпало хоть одной буквой, значит, поправь `selector` в файле и сделай `kubectl apply -f service.yaml`.',
    ],
    prevent: 'Метку меняют сразу везде: в `Deployment` и в `Service`. После правки сервиса смотрят `kubectl get endpointslices`: `<unset>` видно за секунду, а жалоба покупателя приходит через полчаса.',
    lesson: 'kube-service',
  },
  solution: ['kubectl get endpointslices', "sed -i 's/app: shop-api/app: api/' service.yaml", 'kubectl apply -f service.yaml'],
}
