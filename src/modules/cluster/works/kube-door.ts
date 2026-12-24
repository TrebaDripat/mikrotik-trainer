import { saw, type LearnDef } from '@/shared/bench'
import type { Machine } from '@/core/shell'
import { already, answering, catalogOpens, emptyLaptop, kube, lostOne, MINUTE, names, readyApi } from '../stage'

const start = () => already(emptyLaptop(), ['kubectl apply -f api.yaml'], 5 * MINUTE)
/** По алфавиту, как в таблице `kubectl get pods`. */
const [first, second] = names(start()).sort()

export const work: LearnDef<Machine> = {
  id: 'kube-door',
  kind: 'learn',
  intro: 'Три копии `api` работают, а покупатели стоят на улице: войти некуда. Нужны две вещи: постоянный адрес перед подами и дверь наружу.',
  start,
  steps: [
    {
      id: 'addresses',
      ask: 'Посмотри, какие адреса у копий',
      why: 'У каждого пода свой адрес, он в колонке `IP`. Кажется, что этого хватит: бери любой и заходи.',
      commands: ['kubectl get pods -o wide'],
      done: saw(/10\.244\.\d+\.\d+/),
      saw: 'Адреса на `10.244` живут только внутри кластера, с улицы по ним не попасть. Запомни адрес первого пода, сейчас проверим его на прочность.',
    },
    {
      id: 'moved',
      ask: 'Удали один под и сравни адреса',
      why: 'Поды уходят и приходят постоянно: при каждом обновлении, при каждом сбое. Посмотрим, что станет с адресом.',
      commands: [`kubectl delete pod ${first}`, 'kubectl rollout status deployment/api', 'kubectl get pods -o wide'],
      done: (now) => lostOne(now) && readyApi(now.state) >= 3 && saw(/10\.244\.\d+\.\d+/)(now),
      saw: 'Копия новая, и адрес новый. Дать покупателям адрес пода всё равно что записать номер одного таксиста: завтра он уволится. Нужен номер диспетчера.',
    },
    {
      id: 'labels',
      ask: 'Посмотри, какой ярлык висит на подах',
      why: 'Диспетчер не помнит ни имён, ни адресов. Он ищет поды по [[label|метке]], а её каждая новая копия получает из `Deployment`.',
      commands: ['kubectl get pods --show-labels'],
      done: saw(/app=api/),
      saw: 'У всех трёх стоит `app=api`, у новичка тоже. Имена и адреса меняются, ярлык остаётся: за него и зацепимся.',
    },
    {
      id: 'service',
      ask: 'Поставь перед подами постоянный адрес',
      why: 'Это [[k8s-service|Service]]. В файле `selector` говорит, кого искать, `port` — на каком порту ждать самому, `targetPort` — куда передавать в поде.',
      commands: ['cat service.yaml', 'kubectl apply -f service.yaml', 'kubectl get svc'],
      done: (now) => kube(now.state).services.some((item) => item.name === 'api') && saw(/CLUSTER-IP/)(now),
      saw: 'У `api` появился `CLUSTER-IP`. Он останется прежним, сколько бы подов ни сменилось. Внутри кластера сервис знают и по имени: другие программы пишут просто `http://api`.',
    },
    {
      id: 'found',
      ask: 'Проверь, кого он нашёл',
      why: 'Если метка в `selector` написана с ошибкой, `Service` всё равно создастся и промолчит. Поэтому список найденных подов смотрят всегда.',
      commands: ['kubectl get endpointslices'],
      done: saw(/ENDPOINTS[\s\S]*10\.244\.\d+\.\d+/),
      saw: 'В колонке `ENDPOINTS` адреса всех трёх подов. Кластер обновляет этот список сам. Если вместо адресов здесь `<unset>`, то по такой метке никого нет.',
    },
    {
      id: 'ingress',
      ask: 'Открой дверь с улицы',
      why: 'Адрес сервиса тоже виден только внутри. Наружу смотрит [[ingress|Ingress]]: он читает имя сайта и путь и решает, какому сервису отдать запрос.',
      commands: ['cat ingress.yaml', 'kubectl apply -f ingress.yaml', 'kubectl get ingress'],
      done: (now) => kube(now.state).ingresses.length > 0 && saw(/HOSTS[\s\S]*shop\.example/)(now),
      saw: 'Кто спросит `shop.example`, того пустят. В `ADDRESS` тот самый адрес, на который смотрит домен магазина. На картинке открылась дверь, и покупатели пошли к подам. Запросы на `/api` попадают в твой `Service`, а витрина `web` здесь ещё не запущена.',
    },
    {
      id: 'again',
      ask: 'Удали ещё один под и посмотри на покупателей',
      why: 'Ради этого всё и затевалось. Следи за счётчиком ошибок у входа.',
      commands: [`kubectl delete pod ${second}`, 'kubectl get endpointslices'],
      done: (now) => lostOne(now) && catalogOpens(now.state) && answering(now.state) > 0,
      saw: 'Под сменился, адрес сменился, а покупатели получают свои `200`. Список адресов в `Service` обновился раньше, чем кто-то успел заметить.',
    },
  ],
  outro: [
    'Под — таксист, `Service` — диспетчер, `Ingress` — дверь с вывеской.',
    'Адрес пода живёт столько же, сколько под. Нигде его не записывай.',
    '`Service` находит поды по метке. Не отвечает, а поды целы? Первым делом `kubectl get endpointslices`.',
    '`Ingress` — только правило. Чтобы оно работало, в кластере должна стоять программа, которая такие правила читает; здесь она уже есть.',
  ],
}
