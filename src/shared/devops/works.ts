import type { DevLevelId } from './lessons'

/**
 * Всё, что в направлении DevOps делают руками: задания по шагам и поломки. Здесь оглавление для ссылок и счёта,
 * сами задания лежат в своих разделах: terminal, git, delivery, cluster, oncall.
 */
export type WorkPlace = 'terminal' | 'git' | 'delivery' | 'cluster' | 'oncall'

interface WorkBase {
  id: string
  place: WorkPlace
  title: string
  /** Ступень, после которой за это стоит браться. */
  level: DevLevelId
}
/** Учимся по шагам: что получится в конце. */
export interface LearnInfo extends WorkBase {
  kind: 'learn'
  result: string
}
/** Уже сломано: кто пишет и что говорит, без терминов и без верного диагноза. */
export interface FixInfo extends WorkBase {
  kind: 'fix'
  from: string
  text: string
}
export type WorkInfo = LearnInfo | FixInfo

export const WORKS = [
  // ---------- терминал: научиться ----------
  { id: 'look-around', place: 'terminal', kind: 'learn', level: 'server', title: 'Осмотреться на сервере', result: 'Скажешь, кто ты, где ты и что на этом сервере живёт.' },
  { id: 'files-rights', place: 'terminal', kind: 'learn', level: 'server', title: 'Файлы, папки и права', result: 'Разложишь файлы выпуска и вылечишь Permission denied.' },
  { id: 'read-logs', place: 'terminal', kind: 'learn', level: 'server', title: 'Найти строку в журнале', result: 'Из сотен строк достанешь ту, которая объясняет ошибку 500.' },
  { id: 'run-service', place: 'terminal', kind: 'learn', level: 'server', title: 'Программа становится службой', result: 'Магазин сам поднимется после сбоя и после перезагрузки.' },
  { id: 'nginx-site', place: 'terminal', kind: 'learn', level: 'web', title: 'Nginx перед магазином', result: 'Покупатель приходит на порт 80, а программа спокойно сидит внутри на 8080.' },
  { id: 'night-backup', place: 'terminal', kind: 'learn', level: 'scripts', title: 'Копия базы по ночам', result: 'Скрипт сам сделает копию в три часа ночи.' },
  { id: 'first-container', place: 'terminal', kind: 'learn', level: 'containers', title: 'Первый контейнер', result: 'Запустишь nginx в контейнере, заглянешь внутрь и уберёшь за собой.' },
  { id: 'own-image', place: 'terminal', kind: 'learn', level: 'containers', title: 'Свой образ', result: 'Упакуешь api магазина и запустишь из образа контейнер.' },
  { id: 'compose-shop', place: 'terminal', kind: 'learn', level: 'containers', title: 'Магазин одной командой', result: 'Пять программ поднимутся вместе, а заказы переживут пересборку.' },
  // ---------- терминал: починить ----------
  { id: 'site-down', place: 'terminal', kind: 'fix', level: 'web', title: 'Сайт не открывается', from: 'Марина, менеджер', text: 'Магазин не открывается совсем. Браузер пишет, что не удалось подключиться к серверу. Час назад всё работало.' },
  { id: 'bad-gateway', place: 'terminal', kind: 'fix', level: 'web', title: '502 вместо каталога', from: 'Марина, менеджер', text: 'Захожу в каталог, а там белая страница и «502 Bad Gateway». Главная при этом открывается.' },
  { id: 'disk-full', place: 'terminal', kind: 'fix', level: 'server', title: 'Заказы не сохраняются', from: 'Марина, менеджер', text: 'Покупатели жалуются: нажимают «Оформить», и вылезает ошибка. Каталог открывается, цены на месте.' },
  { id: 'port-busy', place: 'terminal', kind: 'fix', level: 'server', title: 'Новая версия не стартует', from: 'Илья, разработчик', text: 'Выкатил 1.5.0, перезапустил службу, а на сайте всё равно старая версия. Служба падает сразу после запуска.' },
  { id: 'no-rights', place: 'terminal', kind: 'fix', level: 'server', title: 'После выкатки всё упало', from: 'Илья, разработчик', text: 'Залил новые файлы на сервер, как обычно, и магазин лёг. Код я проверил, у меня он работает.' },
  { id: 'after-reboot', place: 'terminal', kind: 'fix', level: 'server', title: 'После перезагрузки тишина', from: 'Хостинг', text: 'Ночью мы обслуживали оборудование и перезагрузили ваш сервер. С нашей стороны всё в порядке.' },
  { id: 'cert-expired', place: 'terminal', kind: 'fix', level: 'web', title: 'Браузер пугает покупателей', from: 'Марина, менеджер', text: 'Вместо магазина красная страница: «Подключение не защищено». Мы ничего не меняли, честно.' },
  { id: 'cron-silent', place: 'terminal', kind: 'fix', level: 'scripts', title: 'Копий базы нет уже неделю', from: 'Директор', text: 'Попросил показать вчерашнюю копию базы, а последняя недельной давности. Скрипт же настроили.' },
  { id: 'memory-hog', place: 'terminal', kind: 'fix', level: 'server', title: 'Сервер еле дышит', from: 'Марина, менеджер', text: 'Каталог открывается по десять секунд. Народу на сайте мало, акций сегодня нет.' },
  { id: 'crash-loop', place: 'terminal', kind: 'fix', level: 'containers', title: 'Контейнер падает по кругу', from: 'Илья, разработчик', text: 'Собрал новый образ api, запустил. Контейнер вроде есть, а каталог не отвечает.' },
  { id: 'container-localhost', place: 'terminal', kind: 'fix', level: 'containers', title: 'api не видит базу', from: 'Илья, разработчик', text: 'Перенёс магазин в контейнеры. База точно запущена, а api пишет, что не может к ней подключиться. На моём ноутбуке те же настройки работали.' },
  { id: 'lost-data', place: 'terminal', kind: 'fix', level: 'containers', title: 'После обновления пропали заказы', from: 'Марина, менеджер', text: 'После обновления базы список заказов пустой. Утром там было две тысячи строк.' },
  // ---------- Git ----------
  { id: 'git-first', place: 'git', kind: 'learn', level: 'git', title: 'Первые коммиты', result: 'Сохранишь две версии проекта и увидишь, чем они отличаются.' },
  { id: 'git-branch', place: 'git', kind: 'learn', level: 'git', title: 'Ветка и слияние', result: 'Сделаешь акцию в отдельной ветке и вольёшь её, не трогая рабочую версию.' },
  { id: 'git-clash', place: 'git', kind: 'learn', level: 'git', title: 'Разнять конфликт', result: 'Двое поправили одну цену, и ты решишь, какая останется.' },
  { id: 'git-team', place: 'git', kind: 'learn', level: 'git', title: 'Вместе с коллегой', result: 'Поймёшь, почему push отклонён, и отдашь свою работу, не стерев чужую.' },
  { id: 'git-tidy', place: 'git', kind: 'learn', level: 'git', title: 'Ровная история', result: 'Перенесёшь свою ветку на свежую main через rebase.' },
  { id: 'git-rescue', place: 'git', kind: 'learn', level: 'git', title: 'Вернуть потерянное', result: 'Отменишь правку четырьмя способами и поймёшь, когда какой.' },
  { id: 'git-wrong-branch', place: 'git', kind: 'fix', level: 'git', title: 'Коммит не в ту ветку', from: 'Илья, разработчик', text: 'Забыл переключиться и сделал два коммита прямо в main. На сервер ещё не отдавал. Как теперь их перенести?' },
  { id: 'git-detached', place: 'git', kind: 'fix', level: 'git', title: 'Коммиты исчезли', from: 'Илья, разработчик', text: 'Вчера смотрел старую версию и что-то поправил, сделал коммит. Сегодня переключился на main, а моей правки нигде нет.' },
  { id: 'git-secret', place: 'git', kind: 'fix', level: 'git', title: 'Пароль в коммите', from: 'Илья, разработчик', text: 'Кажется, я закоммитил файл с паролем от базы. На сервер ещё не отдавал, просто удалить его?' },
  { id: 'git-bad-release', place: 'git', kind: 'fix', level: 'git', title: 'После какой правки сломалось', from: 'Марина, менеджер', text: 'Скидка считается неправильно. В понедельник было верно, с тех пор вы меняли что-то раз десять.' },
  // ---------- конвейер ----------
  { id: 'image-fast', place: 'delivery', kind: 'learn', level: 'containers', title: 'Сборка за секунды', result: 'Переставишь строки Dockerfile так, чтобы правка кода не качала всё заново.' },
  { id: 'image-slim', place: 'delivery', kind: 'learn', level: 'containers', title: 'Лёгкий образ', result: 'Уберёшь из образа всё, что нужно только при сборке.' },
  { id: 'pipeline-catch', place: 'delivery', kind: 'learn', level: 'delivery', title: 'Поймать до покупателей', result: 'Соберёшь конвейер, мимо которого не пройдёт ни одна плохая правка.' },
  { id: 'rollout-zero', place: 'delivery', kind: 'learn', level: 'delivery', title: 'Обновить без единой ошибки', result: 'Выкатишь новую версию так, что покупатели ничего не заметят.' },
  { id: 'rollout-canary', place: 'delivery', kind: 'learn', level: 'delivery', title: 'Канарейка спасает магазин', result: 'Плохую версию увидит один покупатель из двадцати, а не все.' },
  { id: 'infra-first', place: 'delivery', kind: 'learn', level: 'iac', title: 'Облако из текста', result: 'Опишешь сервер, базу и сеть и поднимешь их через plan и apply.' },
  { id: 'infra-drift', place: 'delivery', kind: 'learn', level: 'iac', title: 'Кто-то поправил руками', result: 'Найдёшь расхождение между кодом и облаком и решишь, кто прав.' },
  // ---------- кластер ----------
  { id: 'kube-first', place: 'cluster', kind: 'learn', level: 'kube', title: 'Первый Deployment', result: 'Запустишь три копии api и увидишь, кто их создал.' },
  { id: 'kube-heal', place: 'cluster', kind: 'learn', level: 'kube', title: 'Кластер чинит себя', result: 'Удалишь под, выключишь сервер и посмотришь, как копии вернутся сами.' },
  { id: 'kube-door', place: 'cluster', kind: 'learn', level: 'kube', title: 'Дверь для покупателей', result: 'Соединишь поды постоянным адресом и пустишь к ним людей.' },
  { id: 'kube-update', place: 'cluster', kind: 'learn', level: 'kube', title: 'Обновление и откат', result: 'Выкатишь новую версию, наступишь на битый образ и вернёшься назад.' },
  { id: 'kube-rush', place: 'cluster', kind: 'learn', level: 'kube', title: 'Наплыв покупателей', result: 'Копии прибавятся сами, когда станет тесно, и уйдут, когда станет тихо.' },
  { id: 'kube-image', place: 'cluster', kind: 'fix', level: 'kube', title: 'Новая версия не появилась', from: 'Илья, разработчик', text: 'Выкатил 1.5.0 час назад, а в магазине всё старое. Ошибок у покупателей нет.' },
  { id: 'kube-crash', place: 'cluster', kind: 'fix', level: 'kube', title: 'Поды падают по кругу', from: 'Илья, разработчик', text: 'Добавил в api новую настройку, на ноутбуке работает. В кластере каталог лежит.' },
  { id: 'kube-pending', place: 'cluster', kind: 'fix', level: 'kube', title: 'Копии не запускаются', from: 'Марина, менеджер', text: 'Завтра акция, попросили добавить мощности. Вчера всё подготовили, а сайт как был медленный, так и остался.' },
  { id: 'kube-oom', place: 'cluster', kind: 'fix', level: 'kube', title: 'Код 137', from: 'Илья, разработчик', text: 'api работает минут пять и перезапускается. В журнале ни одной ошибки, просто обрывается на полуслове.' },
  { id: 'kube-selector', place: 'cluster', kind: 'fix', level: 'kube', title: 'Все живы, а магазин лежит', from: 'Марина, менеджер', text: 'Магазин отвечает «503». Илья говорит, что у него все поды зелёные.' },
  { id: 'kube-probe', place: 'cluster', kind: 'fix', level: 'kube', title: 'Running, но 0/1', from: 'Илья, разработчик', text: 'Поды запустились, в журнале всё хорошо, а покупателей к ним не пускают.' },
  // ---------- дежурство ----------
  { id: 'bad-release', place: 'oncall', kind: 'fix', level: 'watch', title: 'Ошибки после выкатки', from: 'Оповещение', text: 'Доля ошибок 5xx в api выше 5 % уже три минуты.' },
  { id: 'disk-creep', place: 'oncall', kind: 'fix', level: 'watch', title: 'Диск кончится ночью', from: 'Оповещение', text: 'На диске db-1 осталось 9 %. С такой скоростью место закончится через четыре часа.' },
  { id: 'db-connections', place: 'oncall', kind: 'fix', level: 'watch', title: 'База не пускает', from: 'Марина, менеджер', text: 'То открывается, то нет. Обновляю страницу пять раз, и на шестой везёт.' },
  { id: 'slow-query', place: 'oncall', kind: 'fix', level: 'watch', title: 'Каталог думает десять секунд', from: 'Марина, менеджер', text: 'Открываю каталог и иду за кофе. Корзина и заказы при этом быстрые.' },
  { id: 'memory-leak', place: 'oncall', kind: 'fix', level: 'watch', title: 'Падает каждые три часа', from: 'Оповещение', text: 'api перезапустился четвёртый раз за сутки.' },
  { id: 'pay-down', place: 'oncall', kind: 'fix', level: 'watch', title: 'Оплата зависает', from: 'Марина, менеджер', text: 'Покупатели жмут «Оплатить», крутится колёсико, потом тормозит уже весь сайт.' },
  { id: 'mail-queue', place: 'oncall', kind: 'fix', level: 'watch', title: 'Письма не приходят', from: 'Марина, менеджер', text: 'Заказы оформляются, а письма о них не приходят. Люди звонят и спрашивают, прошёл ли заказ.' },
  { id: 'cache-cold', place: 'oncall', kind: 'fix', level: 'watch', title: 'Почистили кэш, и всё легло', from: 'Илья, разработчик', text: 'Цены обновились не у всех, я сбросил кэш. После этого магазин еле шевелится.' },
  { id: 'sale-rush', place: 'oncall', kind: 'fix', level: 'watch', title: 'Чёрная пятница', from: 'Оповещение', text: 'Время ответа api выше 2 секунд. Запросов в шесть раз больше обычного.' },
  { id: 'midnight-cert', place: 'oncall', kind: 'fix', level: 'watch', title: 'Ровно в полночь', from: 'Оповещение', text: 'Проверка снаружи: https://shop.example не отвечает. Все службы внутри зелёные.' },
  { id: 'false-alarm', place: 'oncall', kind: 'fix', level: 'watch', title: 'Телефон звонит каждую ночь', from: 'Оповещение', text: 'CPU worker выше 80 %. Пятую ночь подряд, ровно в три часа.' },
] as const satisfies readonly WorkInfo[]

export type WorkId = (typeof WORKS)[number]['id']

const BY_ID = new Map<string, WorkInfo>(WORKS.map((work) => [work.id, work]))
export const workInfo = (id: WorkId): WorkInfo & { id: WorkId } => BY_ID.get(id) as WorkInfo & { id: WorkId }
/** Задания одного раздела по порядку. */
export const worksIn = (place: WorkPlace): (WorkInfo & { id: WorkId })[] => WORKS.filter((work) => work.place === place)

/** Стенды раздела «Конвейер». */
export type LineId = 'image' | 'pipeline' | 'rollout' | 'infra'
/** Разделы шпаргалки DevOps. */
export type NotesSection = 'commands' | 'symptoms' | 'pairs' | 'tables' | 'checklists' | 'glossary'
