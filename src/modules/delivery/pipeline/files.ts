import { SHOP } from '@/core/shell/shop'
import { enabled, type Line, type StageId } from './logic'

/** Та же лента текстом: файл для GitHub Actions и файл для GitLab CI. Собирается из включённых этапов. */
export type System = 'github' | 'gitlab'

export const FILE_NAME: Record<System, string> = { github: '.github/workflows/ci.yml', gitlab: '.gitlab-ci.yml' }

/** Строка файла и, если она ключевая, пояснение к ней. */
export type FileLine = [text: string, note?: string]
/** Кусок файла: head - шапка, остальное - задание одного этапа. */
export interface FileBlock {
  id: StageId | 'head'
  lines: FileLine[]
}

/** Имя задания в обоих файлах. Слово image в GitLab занято, поэтому сборка - build. */
export const JOB: Record<StageId, string> = { lint: 'lint', leaks: 'leaks', test: 'test', build: 'build', scan: 'scan', staging: 'staging', approve: 'approve', prod: 'production' }

/** Главная строка этапа: её же печатает журнал. */
export const COMMAND: Record<System, Record<StageId, string>> = {
  github: {
    lint: 'ruff check .',
    leaks: 'docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:<версия> git /repo -v --redact',
    test: 'pytest',
    build: 'docker/build-push-action@v7',
    scan: 'aquasecurity/trivy-action@<полный SHA>',
    staging: './deploy.sh staging "$IMAGE"',
    approve: 'echo "Можно выкатывать"',
    prod: './deploy.sh production "$IMAGE"',
  },
  gitlab: {
    lint: 'ruff check .',
    leaks: 'gitleaks git -v --redact',
    test: 'pytest',
    build: 'docker build -t "$IMAGE" .',
    scan: 'trivy image --exit-code 1 --severity HIGH,CRITICAL "$IMAGE"',
    staging: './deploy.sh staging "$IMAGE"',
    approve: 'echo "Можно выкатывать"',
    prod: './deploy.sh production "$IMAGE"',
  },
}
const { github, gitlab } = COMMAND

const IMAGE = `${SHOP.registry}/api`
const CHECKOUT: FileLine = ['      - uses: actions/checkout@v7', 'Машина приходит пустой, поэтому первым делом забирают код.']
const SAME_IMAGE = 'Тот же образ, что собрали раньше. Заново для прода не собирают: новую коробку никто бы не проверил.'
const EXIT_CODE = 'Нашлась ошибка — программа вернёт код 1, и конвейер встанет. Код 0 значит «всё хорошо».'

/** Задания GitHub без первых двух строк: имя, needs и runs-on дописывает сборка файла. */
const GITHUB: Record<StageId, FileLine[]> = {
  lint: [['    steps:'], CHECKOUT, ['      - uses: actions/setup-python@v7'], ['        with: { python-version: "3.14" }', 'Кавычки нужны: без них `3.10` превратится в число 3.1.'], ['      - run: pip install ruff'], [`      - run: ${github.lint}`, EXIT_CODE]],
  leaks: [['    steps:'], ['      - uses: actions/checkout@v7'], ['        with: { fetch-depth: 0 }', 'Забрать всю историю. Обычно берут один последний коммит, а пароль мог лежать в прошлом.'], [`      - run: ${github.leaks}`, '`--redact` прячет найденный пароль, иначе он попадёт ещё и в журнал.']],
  test: [
    ['    services:', 'Настоящая база на время тестов. Исчезнет вместе с машиной.'],
    ['      postgres:'],
    ['        image: postgres:18'],
    ['        env: { POSTGRES_PASSWORD: test, POSTGRES_DB: shop_test }'],
    ['        ports: ["5432:5432"]'],
    ['        options: --health-cmd pg_isready --health-interval 10s --health-timeout 5s --health-retries 5', 'Подождать, пока база проснётся, и только потом начинать.'],
    ['    env: { DATABASE_URL: "postgresql://postgres:test@localhost:5432/shop_test" }'],
    ['    steps:'],
    ['      - uses: actions/checkout@v7'],
    ['      - uses: actions/setup-python@v7'],
    ['        with: { python-version: "3.14", cache: pip }', 'Скачанные библиотеки останутся на следующий раз, и сборка пойдёт быстрее.'],
    ['      - run: pip install -r requirements.txt'],
    [`      - run: ${github.test}`, 'Упал хоть один тест — код 1, и дальше правка не едет.'],
  ],
  build: [
    ['    steps:'],
    ['      - uses: docker/setup-buildx-action@v4'],
    ['      - uses: docker/login-action@v4'],
    ['        with:'],
    [`          registry: ${SHOP.registry}`],
    ['          username: ${{ vars.REGISTRY_USER }}'],
    ['          password: ${{ secrets.REGISTRY_PASSWORD }}', 'Сам пароль лежит в настройках репозитория, в файле только его имя.'],
    [`      - uses: ${github.build}`],
    ['        with: { push: true, tags: "${{ env.IMAGE }}" }', 'Собрать и сразу положить в реестр под именем из шапки.'],
  ],
  scan: [
    ['    steps:'],
    [`      - uses: ${github.scan}`, 'Сюда ставят полный номер коммита, а не тег. В марте 2026 года теги этой самой проверки подменили вредным кодом.'],
    ['        with: { image-ref: "${{ env.IMAGE }}", severity: "HIGH,CRITICAL", exit-code: "1" }', 'Без `exit-code: "1"` дыры напечатают, а этап останется зелёным.'],
    ['        env: { TRIVY_USERNAME: "${{ vars.REGISTRY_USER }}", TRIVY_PASSWORD: "${{ secrets.REGISTRY_PASSWORD }}" }'],
  ],
  staging: [['    environment: staging', 'Среда со своими паролями: ключ от прода этому заданию не достанется.'], ['    concurrency: deploy-staging', 'Две выкатки разом не поедут: вторая подождёт первую.'], ['    steps:'], ['      - uses: actions/checkout@v7'], [`      - run: ${github.staging}`, SAME_IMAGE]],
  approve: [
    ['    environment: approval', 'Самого «да» в файле нет. Его включают в настройках: Settings → Environments → Required reviewers. Для закрытого репозитория это есть только на тарифе Enterprise.'],
    ['    steps:'],
    [`      - run: ${github.approve}`],
  ],
  prod: [['    environment: production'], ['    concurrency: deploy-production'], ['    steps:'], ['      - uses: actions/checkout@v7'], [`      - run: ${github.prod}`, SAME_IMAGE]],
}

const GITLAB: Record<StageId, FileLine[]> = {
  lint: [['  script:'], ['    - pip install ruff'], [`    - ${gitlab.lint}`, EXIT_CODE]],
  leaks: [['  image: { name: "ghcr.io/gitleaks/gitleaks:<версия>", entrypoint: [""] }', 'Впиши номер версии, которую проверил. С `latest` завтра приедет другая программа.'], ['  variables: { GIT_DEPTH: "0" }', 'Забрать всю историю, а не последние коммиты: пароль мог лежать в прошлом.'], ['  script:'], [`    - ${gitlab.leaks}`, '`--redact` прячет найденный пароль, иначе он попадёт ещё и в журнал.']],
  test: [
    ['  services: [{ name: "postgres:18", alias: db }]', 'Настоящая база на время тестов. Программа найдёт её по имени `db`, а не `localhost`.'],
    ['  variables:'],
    ['    POSTGRES_DB: shop_test'],
    ['    POSTGRES_PASSWORD: test'],
    ['    DATABASE_URL: "postgresql://postgres:test@db:5432/shop_test"'],
    ['  script:'],
    ['    - pip install -r requirements.txt'],
    [`    - ${gitlab.test}`, 'Упал хоть один тест — код 1, и дальше правка не едет.'],
  ],
  build: [
    ['  image: docker:29-cli'],
    ['  services: ["docker:29-dind"]', 'Docker внутри Docker. Раннеру для этого нужен режим `privileged`.'],
    ['  variables: { DOCKER_TLS_CERTDIR: /certs }'],
    ['  script:'],
    [`    - echo "$REGISTRY_PASSWORD" | docker login ${SHOP.registry} -u "$REGISTRY_USER" --password-stdin`, 'Пароль лежит в настройках проекта: Settings → CI/CD → Variables. В файле только его имя.'],
    [`    - ${gitlab.build}`],
    ['    - docker push "$IMAGE"', 'Положить в реестр: оттуда его возьмут остальные этапы.'],
  ],
  scan: [
    ['  image: { name: "aquasec/trivy:<версия>", entrypoint: [""] }', 'Впиши номер версии, которую проверил. В марте 2026 года несколько выпусков этой программы оказались вредными.'],
    ['  variables: { TRIVY_USERNAME: "$REGISTRY_USER", TRIVY_PASSWORD: "$REGISTRY_PASSWORD" }'],
    ['  script:'],
    [`    - ${gitlab.scan}`, 'Без `--exit-code 1` дыры напечатают, а этап останется зелёным.'],
  ],
  staging: [['  environment: staging', 'Среда со своими переменными: ключ от прода этому заданию не достанется.'], ['  resource_group: staging', 'Две выкатки разом не поедут: вторая подождёт первую.'], ['  script:'], [`    - ${gitlab.staging}`, SAME_IMAGE]],
  approve: [['  rules: [{ when: manual }]', 'Задание ждёт, пока человек нажмёт кнопку. Написанное внутри `rules`, оно останавливает весь конвейер. Вне `rules` остальные этапы его не ждут.'], ['  script:'], [`    - ${gitlab.approve}`]],
  prod: [['  environment: production'], ['  resource_group: production'], ['  script:'], [`    - ${gitlab.prod}`, SAME_IMAGE]],
}

const githubHead: FileLine[] = [
  ['name: ci'],
  ['on:'],
  ['  push: { branches: [main] }', 'Запускается сам, как только правка попала в `main`. Проверки обычно гоняют и на каждый pull request.'],
  ['permissions: { contents: read }', 'Роботу можно только читать код. Больше он не получит, даже если его обманут.'],
  ['env:'],
  [`  IMAGE: ${IMAGE}:\${{ github.sha }}`, 'Имя образа с номером правки: всегда видно, что именно сейчас работает.'],
  ['jobs:'],
]

const gitlabHead = (jobs: string): FileLine[] => [
  [`stages: [${jobs}]`, 'Порядок этапов, одна строка на весь файл. Переставь этап на ленте, и слова поменяются местами.'],
  ['workflow:'],
  ['  rules:'],
  ['    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH', 'Запускается сам, но только для главной ветки.'],
  ['default: { image: "python:3.14" }', 'Задание, которое не назвало свой образ, пойдёт в этом.'],
  [`variables: { IMAGE: "${IMAGE}:$CI_COMMIT_SHA" }`, 'Имя образа с номером правки: всегда видно, что именно сейчас работает.'],
]

export function fileOf(system: System, line: Line): FileBlock[] {
  const stages = enabled(line)
  if (system === 'gitlab') return [{ id: 'head', lines: gitlabHead(stages.map((id) => JOB[id]).join(', ')) }, ...stages.map((id) => ({ id, lines: [[`${JOB[id]}:`], [`  stage: ${JOB[id]}`], ...GITLAB[id]] as FileLine[] }))]
  return [
    { id: 'head', lines: githubHead },
    ...stages.map((id, at) => {
      const before = stages[at - 1]
      const lines: FileLine[] = [[`  ${JOB[id]}:`]]
      if (before) lines.push([`    needs: ${JOB[before]}`, `Ждёт, пока пройдёт \`${JOB[before]}\`. Без этой строки GitHub запустил бы их рядом, одновременно.`])
      lines.push(['    runs-on: ubuntu-26.04', at === 0 ? '[[runner|Раннер]]: чистая машина, которую дают на одно задание и потом стирают.' : undefined], ...GITHUB[id])
      return { id, lines }
    }),
  ]
}

export const textOf = (blocks: FileBlock[]) => blocks.flatMap((block) => block.lines.map(([text]) => text)).join('\n')
