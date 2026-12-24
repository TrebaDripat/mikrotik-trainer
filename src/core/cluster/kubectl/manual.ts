import type { Manual } from '@/shared/bench/types'
import { KINDS, type KindId } from '../kinds'

/** Справка kubectl по-русски: из неё берутся и «Разбор команды», и список разрешённых ключей. */

const NAMESPACE = { '-n': 'в каком пространстве имён; здесь есть только default', '--namespace': 'в каком пространстве имён; здесь есть только default', '-A': 'во всех пространствах имён сразу', '--all-namespaces': 'во всех пространствах имён сразу' }
const LABEL = { '-l': 'только с такой меткой: app=api', '--selector': 'только с такой меткой: app=api' }
const OUTPUT = { '-o': 'в каком виде: wide — шире, yaml — целиком, name — только имена', '--output': 'в каком виде: wide, yaml, json, name' }
const FILE = { '-f': 'из какого файла или папки', '--filename': 'из какого файла или папки' }
const DRY = { '--dry-run': 'только показать, что получится: client или server' }
const CONTAINER = { '-c': 'какой контейнер в поде', '--container': 'какой контейнер в поде' }

/** Виды объектов после get, describe и прочих: подходят и полные имена, и короткие. */
const kinds = (ids: KindId[], arg: string): Record<string, Manual> => Object.fromEntries(KINDS.filter(({ id }) => ids.includes(id)).flatMap(({ names, about }) => names.map((name) => [name, { about, args: [arg] }])))
const ALL = KINDS.map(({ id }) => id)
const DEPLOYMENT = kinds(['deployments'], 'какой')
const NODE = ['какой узел']
const WHOSE = ['чей: deployment/имя']

export const kubectlManual: Manual = {
  about: 'говорит с кластером Kubernetes',
  flags: NAMESPACE,
  takes: ['-n', '--namespace'],
  args: ['что сделать'],
  sub: {
    get: {
      about: 'показать объекты таблицей',
      flags: { ...OUTPUT, ...LABEL, '-w': 'следить за переменами', '--watch': 'следить за переменами', '--show-labels': 'и метки тоже', '--sort-by': 'по какому полю сортировать', '--field-selector': 'только с таким полем: status.phase=Running', '--no-headers': 'без шапки' },
      takes: ['-o', '--output', '-l', '--selector', '--sort-by', '--field-selector'],
      sub: { ...kinds(ALL, 'какой именно'), all: { about: 'всё главное сразу; настройки и вход сюда не входят' } },
      args: ['что показать: вид или вид/имя'],
    },
    describe: { about: 'рассказать об объекте подробно, события в конце', flags: LABEL, takes: ['-l', '--selector'], sub: kinds(ALL, 'какой именно'), args: ['о ком: вид/имя'] },
    events: { about: 'что случилось в кластере, свежее внизу', flags: { '--for': 'только об одном объекте: pod/имя', '--types': 'только такие: Warning' }, takes: ['--for', '--types'] },
    logs: {
      about: 'журнал программы в поде',
      flags: { '-f': 'ждать новых строк', '--follow': 'ждать новых строк', '-p': 'журнал прошлого запуска, до падения', '--previous': 'журнал прошлого запуска, до падения', '--tail': 'сколько последних строк', ...LABEL, ...CONTAINER },
      takes: ['--tail', '-l', '--selector', '-c', '--container'],
      args: ['чей: имя пода или deployment/имя'],
    },
    apply: { about: 'сделать так, как написано в файле', flags: { ...FILE, ...DRY }, takes: ['-f', '--filename'] },
    create: {
      about: 'создать новое; если такое уже есть, откажет',
      flags: { ...FILE, ...DRY, ...OUTPUT },
      takes: ['-f', '--filename', '-o', '--output'],
      sub: {
        deployment: { about: 'Deployment из готового образа', flags: { '--image': 'какой образ', '--replicas': 'сколько копий', '--port': 'какой порт слушает программа' }, takes: ['--image', '--replicas', '--port'], args: ['как назвать'] },
        configmap: { about: 'ConfigMap: настройки', flags: { '--from-literal': 'пара ключ=значение', '--from-file': 'файл целиком', '--from-env-file': 'файл со строками КЛЮЧ=значение' }, takes: ['--from-literal', '--from-file', '--from-env-file'], args: ['как назвать'] },
        secret: { about: 'Secret: пароли и ключи', flags: { '--from-literal': 'пара ключ=значение', '--from-file': 'файл целиком', '--from-env-file': 'файл со строками КЛЮЧ=значение' }, takes: ['--from-literal', '--from-file', '--from-env-file'], sub: { generic: { about: 'обычный, с любыми ключами', args: ['как назвать'] } } },
      },
    },
    run: { about: 'запустить один под без Deployment: упадёт сервер, и он пропадёт', flags: { '--image': 'какой образ', '--port': 'какой порт слушает программа', '-i': 'держать ввод открытым', '-t': 'с терминалом', '--rm': 'удалить после выхода', '--restart': 'поднимать ли снова', ...DRY, ...OUTPUT }, takes: ['--image', '--port', '-o', '--output'], args: ['как назвать'] },
    delete: {
      about: 'удалить',
      flags: { ...FILE, ...LABEL, '--all': 'все такого вида', '--force': 'сразу, не дожидаясь ответа сервера', '--grace-period': 'сколько секунд дать на завершение', '--field-selector': 'только с таким полем: status.phase=Failed', '--wait': 'ждать ли, пока удалится', '--now': 'дать только секунду' },
      takes: ['-f', '--filename', '-l', '--selector', '--grace-period', '--field-selector'],
      sub: kinds(ALL, 'какой именно'),
      args: ['кого: вид/имя'],
    },
    expose: { about: 'поставить перед подами постоянный адрес, Service', flags: { '--port': 'порт сервиса', '--target-port': 'порт программы в поде', '--type': 'ClusterIP — только внутри, NodePort — порт на каждом сервере', '--name': 'как назвать сервис', ...DRY, ...OUTPUT }, takes: ['--port', '--target-port', '--type', '--name', '-o', '--output'], sub: DEPLOYMENT, args: WHOSE },
    scale: { about: 'поменять число копий', flags: { '--replicas': 'сколько копий держать' }, takes: ['--replicas'], sub: DEPLOYMENT, args: WHOSE },
    autoscale: { about: 'поручить число копий автомату, HPA', flags: { '--min': 'не меньше скольких', '--max': 'не больше скольких', '--cpu': 'какую загрузку держать, %', '--cpu-percent': 'какую загрузку держать, %', '--name': 'как назвать' }, takes: ['--min', '--max', '--cpu', '--cpu-percent', '--name'], sub: DEPLOYMENT, args: WHOSE },
    set: {
      about: 'поменять одно поле, не открывая файл',
      sub: {
        image: { about: 'другой образ: так выкатывают новую версию', args: ['чей: deployment/имя', 'контейнер=образ'] },
        env: { about: 'переменные окружения', flags: { '--list': 'показать, какие есть', '--from': 'взять из configmap/имя или secret/имя' }, takes: ['--from'], args: ['чьи: deployment/имя', 'ИМЯ=значение; ИМЯ- убирает'] },
        resources: { about: 'бронь и предел процессора и памяти', flags: { '--limits': 'предел: cpu=500m,memory=256Mi', '--requests': 'бронь: cpu=100m,memory=128Mi' }, takes: ['--limits', '--requests'], args: ['чьи: deployment/имя'] },
      },
    },
    rollout: {
      about: 'следить за выкаткой и возвращать её назад',
      sub: {
        status: { about: 'ждать, пока новая версия встанет', flags: { '--timeout': 'сколько ждать: 60s', '-w': 'ждать до конца', '--watch': 'ждать до конца' }, takes: ['--timeout'], sub: DEPLOYMENT, args: WHOSE },
        history: { about: 'какие выпуски были', flags: { '--revision': 'показать один выпуск подробно' }, takes: ['--revision'], sub: DEPLOYMENT, args: WHOSE },
        undo: { about: 'вернуть прошлый выпуск', flags: { '--to-revision': 'к какому номеру вернуться' }, takes: ['--to-revision'], sub: DEPLOYMENT, args: WHOSE },
        restart: { about: 'заменить все поды новыми по одному', sub: DEPLOYMENT, args: WHOSE },
      },
    },
    exec: { about: 'выполнить команду внутри пода', flags: { '-i': 'держать ввод открытым', '-t': 'с терминалом', ...CONTAINER, '--': 'дальше команда для пода' }, takes: ['-c', '--container'], args: ['в каком поде', 'команда', 'её слова'] },
    'port-forward': { about: 'провести порт с ноутбука прямо в под', args: ['куда: pod/имя или service/имя', 'порт здесь:порт там'] },
    top: { about: 'сколько процессора и памяти тратится на самом деле', flags: { ...LABEL, '--sort-by': 'cpu или memory' }, takes: ['-l', '--selector', '--sort-by'], sub: kinds(['nodes', 'pods'], 'какой именно') },
    cordon: { about: 'не ставить на узел новых подов', args: NODE },
    uncordon: { about: 'снова ставить на узел новые поды', args: NODE },
    drain: { about: 'увести с узла все поды перед работами', flags: { '--ignore-daemonsets': 'служебные поды узла не трогать', '--delete-emptydir-data': 'согласиться потерять временные файлы подов', '--force': 'выселить и поды без хозяина: их никто не вернёт', '--grace-period': 'сколько секунд дать на завершение', '--timeout': 'сколько ждать' }, takes: ['--grace-period', '--timeout'], args: NODE },
    edit: { about: 'открыть объект в редакторе и применить правку', sub: kinds(['deployments', 'services', 'ingresses', 'configmaps', 'secrets', 'hpas'], 'какой именно'), args: ['что: вид/имя'] },
    explain: { about: 'что это за вид объекта', args: ['какой'] },
    config: { about: 'с каким кластером говорит kubectl', sub: { 'get-contexts': { about: 'какие кластеры настроены' }, 'current-context': { about: 'какой выбран сейчас' }, 'use-context': { about: 'переключиться', args: ['на какой'] } } },
    'cluster-info': { about: 'адрес управляющей части' },
    version: { about: 'версии kubectl и кластера', flags: { '--client': 'только своя' } },
  },
}
