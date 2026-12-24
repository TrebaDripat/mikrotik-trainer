import type { Machine } from '@/core/shell'
import { dockerServer } from '@/core/shell/docker/server'
import { all, saw, type LearnDef } from '@/shared/bench'

const running = (m: Machine) => m.docker?.containers.filter((item) => item.state === 'running' && item.running?.program === 'nginx') ?? []

export const work: LearnDef<Machine> = {
  id: 'first-container',
  kind: 'learn',
  intro: 'На этом сервере есть только Docker: ни `nginx`, ни базы, ни магазина. Поднимем веб-сервер, ничего не устанавливая в систему. А потом уберём его так, что и следа не останется.',
  start: dockerServer,
  steps: [
    {
      id: 'run',
      ask: 'Запусти `nginx` в контейнере',
      why: '[[image]] — коробка с программой, [[container|контейнер]] — эта программа в работе. `-d` оставляет её в фоне, `--name` даёт имя. В `-p 8080:80` слева порт сервера, справа порт внутри контейнера.',
      commands: ['docker run -d --name web -p 8080:80 nginx:1.30'],
      done: ({ state }) => running(state).some((item) => item.ports.length > 0),
      slip: ({ state, ran }) =>
        running(state).length > 0 ? 'Контейнер работает, но порт не проброшен, и снаружи к нему не попасть. Убери его через `docker rm -f` и запусти заново с `-p 8080:80`.'
        : ran.some(({ out }) => out.includes('без -d')) ? 'Без `-d` программа заняла терминал, и Ctrl+C её остановил. Добавь `-d`, а старый контейнер сначала удали: `docker rm web`.'
        : ran.some(({ out }) => out.includes('is already in use')) ? 'Имя занято прошлым контейнером. Удали его: `docker rm -f web`.'
        : null,
      saw: 'Образа на сервере не было, это и сказала строка `Unable to find image`. Docker скачал его из реестра по слоям. Последняя длинная строка — номер контейнера: он уже работает.',
    },
    {
      id: 'ps',
      ask: 'Посмотри, что сейчас работает',
      why: '`docker ps` показывает работающие контейнеры. С этой команды начинают, когда что-то не так. Таблица широкая: в узком окне каждая строка переносится, и `PORTS` окажется ниже.',
      commands: ['docker ps'],
      done: saw(/Up .*->80\/tcp/),
      saw: '`STATUS` говорит, сколько он работает. В `PORTS` читай по стрелке: `0.0.0.0:8080->80/tcp`. Слева дверь сервера, открытая всем, справа порт, который слушает программа внутри.',
    },
    {
      id: 'curl',
      ask: 'Открой страницу',
      why: 'Запрос придёт на порт 8080 сервера. Программы с таким портом на сервере нет: Docker передаст запрос в контейнер, на порт 80.',
      commands: ['curl http://localhost:8080'],
      done: saw('Welcome to nginx!'),
      slip: ({ ran }) => (ran.some(({ line, out }) => /curl/.test(line) && /port 80 /.test(out)) ? 'На порту 80 самого сервера никого нет: наружу отдан порт 8080, левый из пары. Добавь `:8080`.' : null),
      saw: 'Страницу отдал `nginx`, которого в системе нет. Внутри он уверен, что работает на порту 80, и про 8080 не знает.',
    },
    {
      id: 'logs',
      ask: 'Прочитай, что пишет программа внутри',
      why: 'Программа в контейнере пишет журнал не в файл, а прямо на экран. Docker собирает эти строки, и достать их можно в любой момент.',
      commands: ['docker logs web'],
      done: saw(/"GET \/ HTTP\/1\.1" 200/),
      saw: 'Сверху `nginx` рассказывает, как запускался. Последняя строка — твой запрос: кто пришёл, что просил и ответ `200`. Когда контейнер сломан, причину ищут здесь же.',
    },
    {
      id: 'exec',
      ask: 'Загляни внутрь',
      why: '`docker exec` выполняет команду внутри работающего контейнера. Посмотрим, где лежит страница и что там за система.',
      commands: ['docker exec web ls /usr/share/nginx/html', 'docker exec web cat /etc/os-release'],
      done: saw('Debian'),
      saw: 'Внутри `Debian`, хотя сервер на `Ubuntu`. У контейнера свои файлы и свои программы, а ядро общее с сервером. Поэтому он стартует за секунду: загружать систему не нужно.',
    },
    {
      id: 'change',
      ask: 'Поменяй страницу прямо внутри контейнера',
      why: 'Так на работе не делают, и сейчас станет видно почему. Всё, что записано внутри, лежит в самом контейнере, а не в образе.',
      commands: ["docker exec web sh -c 'echo \"Кружки скоро будут\" > /usr/share/nginx/html/index.html'", 'curl http://localhost:8080'],
      done: ({ state, ran }) => (state.docker?.containers.some((item) => item.files['/usr/share/nginx/html/index.html'] !== undefined) ?? false) && ran.some(({ line, out }) => /curl/.test(line) && out !== '' && !out.includes('Welcome')),
      saw: 'Страница новая, образ `nginx:1.30` остался прежним. Запомни эту правку, через шаг она пригодится.',
    },
    {
      id: 'stop',
      ask: 'Останови контейнер и найди его',
      why: 'Остановить — не значит удалить. Обычный `docker ps` покажет только работающие, с `-a` видны все.',
      commands: ['docker stop web', 'docker ps', 'docker ps -a'],
      done: saw(/Exited \(\d+\)/),
      saw: 'В списке с `-a` он на месте: `Exited (0)`. Ноль в скобках — [[exit-code|код выхода]]: программа закончилась сама и без ошибки. Другое число значило бы, что она упала.',
    },
    {
      id: 'again',
      ask: 'Удали его и запусти новый, теперь на порту 8081',
      why: 'Контейнер — вещь одноразовая. Обновляют и чинят не его: старый выбрасывают, а из образа делают новый.',
      commands: ['docker rm web', 'docker run -d --name web -p 8081:80 nginx:1.30', 'curl http://localhost:8081'],
      done: all<Machine>(({ state }) => running(state).some((item) => item.ports.length > 0), saw('Welcome to nginx!')),
      slip: ({ ran }) => (ran.some(({ out }) => out.includes('is already in use')) ? 'Имя `web` держит остановленный контейнер. Сначала `docker rm web`.' : null),
      saw: 'Вернулась прежняя страница: правка умерла вместе со старым контейнером. Поэтому данные, которые жалко, держат снаружи, в томах. Слева теперь 8081, справа всё те же 80: программа внутри не менялась. И качать ничего не пришлось.',
    },
    {
      id: 'clean',
      ask: 'Убери за собой',
      why: '`-f` удаляет и работающий контейнер: сначала останавливает, потом стирает. Образ при этом остаётся, у него своя команда.',
      commands: ['docker rm -f web', 'docker images'],
      done: ({ state, ran }) => state.docker?.containers.length === 0 && ran.some(({ line }) => /docker (images|image ls|rmi|image rm)/.test(line)),
      saw: 'Контейнеров нет, а образ `nginx:1.30` лежит на диске и ждёт следующего раза. `DISK USAGE` — сколько он занимает. Не нужен — `docker rmi nginx:1.30`.',
    },
  ],
  outro: [
    'Образ скачивают один раз, контейнеров из него запускают сколько нужно.',
    'В `-p 8080:80` слева сервер, справа контейнер. Перепутать их — самая частая причина, почему «работает, а не открывается».',
    'Порядок разбора: `docker ps -a`, потом `docker logs`, и только потом `docker exec`.',
    'Всё, что записано внутри контейнера, исчезает вместе с ним.',
  ],
}
