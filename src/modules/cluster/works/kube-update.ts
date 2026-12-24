import { saw, type LearnDef } from '@/shared/bench'
import type { Machine } from '@/core/shell'
import { tagOf } from '../look'
import { api, catalogOpens, kube, readyApi, shopLaptop } from '../stage'

const IMAGE = 'registry.shop.example/api'
const asked = (m: Machine) => tagOf(api(m)?.template.container.image ?? '')

export const work: LearnDef<Machine> = {
  id: 'kube-update',
  kind: 'learn',
  intro: 'Илья выпустил версию 1.5.1. Магазин при этом закрывать нельзя: люди покупают прямо сейчас. Сначала обновимся как надо, потом нарочно наступим на битый образ и посмотрим, кто спасёт магазин.',
  start: shopLaptop,
  steps: [
    {
      id: 'now',
      ask: 'Посмотри, что работает сейчас',
      why: 'Перед любой выкаткой запоминают, с чего начали: какая версия и сколько копий готово. С `-o wide` видно и образ.',
      commands: ['kubectl get deploy -o wide'],
      done: saw(/api:1\.4\.2/),
      saw: '`READY 3/3`: просили три, готовы три. В колонке `IMAGES` версия 1.4.2. Туда, если что, и вернёмся.',
    },
    {
      id: 'roll',
      ask: 'Выкати версию 1.5.1',
      why: 'Меняем в просьбе одну строку, образ. Смотри на цвет версий на картинке: копии сменяются по одной, и новая встаёт раньше, чем уходит старая.',
      commands: [`kubectl set image deployment/api api=${IMAGE}:1.5.1`, 'kubectl rollout status deployment/api'],
      done: ({ state }) => asked(state) === '1.5.1' && readyApi(state, '1.5.1') >= 3 && readyApi(state, '1.4.2') === 0,
      saw: '`successfully rolled out`: все три копии новые. Взгляни на счётчик ошибок: старую копию убирали только тогда, когда новая уже отвечала. Это и есть [[rolling-update|замена по частям]].',
    },
    {
      id: 'sets',
      ask: 'Найди, где осталась старая версия',
      why: 'Поды 1.4.2 исчезли, но дорогу назад кластер не разбирает.',
      commands: ['kubectl get rs', 'kubectl rollout history deployment/api'],
      done: (now) => saw(/DESIRED/)(now) || saw(/REVISION/)(now),
      saw: 'Теперь `ReplicaSet` два: у нового три копии, у старого ноль. Пустой старый нужен для отката: в нём записано, как выглядела прошлая версия.',
    },
    {
      id: 'broken',
      ask: 'Выкати версию, которой не существует',
      why: 'Обычная опечатка: в реестре нет образа `1.5.9`. `kubectl` этого не проверит, ему всё равно.',
      commands: [`kubectl set image deployment/api api=${IMAGE}:1.5.9`, 'sleep 20', 'kubectl get pods'],
      done: saw(/ErrImagePull|ImagePullBackOff/),
      saw: 'Новый под застрял: сервер не может скачать образ. `ErrImagePull` пишут при попытке, `ImagePullBackOff` в паузе между попытками, это одна и та же беда. А три старых пода стоят как стояли.',
    },
    {
      id: 'calm',
      ask: 'Проверь, что видят покупатели',
      why: 'Выкатка сломана. Сломан ли магазин?',
      commands: ['kubectl get deploy'],
      done: (now) => saw(/UP-TO-DATE/)(now) && catalogOpens(now.state),
      saw: '`READY 3/3`, и ошибок у входа нет. Но смотри на `UP-TO-DATE`: там 1. Значит, новой версии досталась одна копия из трёх, и та не поднялась. `3/3` не означает «выкатилось».',
    },
    {
      id: 'reason',
      ask: 'Прочитай, что сломалось',
      why: 'Причину кластер записывает в события. `kubectl events` показывает их по порядку, самое свежее внизу.',
      commands: ['kubectl events'],
      done: saw(/not found/),
      saw: 'В конце длинной строки главное: `1.5.9: not found`. Образа с таким тегом в реестре нет. То же самое написано в конце `kubectl describe pod`.',
    },
    {
      id: 'undo',
      ask: 'Вернись назад',
      why: 'Когда выкатка пошла не так, сначала откатывают и только потом разбираются. `undo` возвращает прошлую версию целиком.',
      commands: ['kubectl rollout undo deployment/api', 'kubectl rollout status deployment/api'],
      done: ({ state, before }) => asked(state) !== asked(before) && readyApi(state, asked(state)) >= 3 && !kube(state).pods.some((pod) => pod.waiting !== null && pod.deletedAt === null),
      saw: 'Застрявший под убран, в просьбе снова 1.5.1. Откат прошёл мгновенно, потому что рабочие копии никуда не уходили.',
    },
    {
      id: 'history',
      ask: 'Посмотри на историю выпусков',
      why: 'Каждая смена образа получает номер. Откат — тоже выпуск, у него свой номер.',
      commands: ['kubectl rollout history deployment/api'],
      done: saw(/REVISION/),
      saw: 'Номер выпуска 1.5.1 стал последним: вернувшись, он переехал в конец списка. К любому номеру можно вернуться командой `kubectl rollout undo deployment/api --to-revision=1`.',
    },
  ],
  outro: [
    'Старую копию убирают, только когда новая готова принимать покупателей. Поэтому битый образ не роняет магазин.',
    'Успех выкатки проверяют через `kubectl rollout status`, а не по `READY`. Сам назад кластер не откатится, это решает человек.',
    'Попробуй потом выкатить 1.5.2. Кластер скажет, что всё хорошо, а покупатели с ним не согласятся.',
  ],
}
