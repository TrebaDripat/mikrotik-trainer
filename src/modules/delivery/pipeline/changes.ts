import type { StageId } from './logic'
import { bar, boxTable, COMMIT, crash, WORK_DIR } from './print'

/** Стопка правок Ильи: что он поменял, что с этим не так, кто это поймает и что будет, если никто. Числа учебные. */
export type ChangeId = 'mug' | 'typo' | 'discount' | 'password' | 'library' | 'setting' | 'slow'

export interface Change {
  id: ChangeId
  /** Как зовём правку: по тому, что в ней не так. */
  name: string
  /** Что написал о ней Илья. */
  title: string
  /** С изъяном ли она. */
  flawed: boolean
  /** Единственный этап, который это видит; null - не видит никто. */
  caughtBy: StageId | null
  file: string
  diff: string[]
  /** Что напечатал этап, который поймал, и на что в этом смотреть. */
  log: string[]
  look: string
  /** Экран покупателя, если правка доехала: подпись и главное. quiet - снаружи ничего не видно. */
  screen: { label: string; big: string; tone: 'ok' | 'quiet' | 'bad' }
  /** Что получили покупатели. */
  reached: string
  noticed: string
  cost: string
  /** Сколько часов команда это разгребала. */
  hours: number
}

export const CHANGES: readonly Change[] = [
  {
    id: 'mug',
    name: 'Новая кружка',
    title: 'Добавил кружку «Пятница»',
    flawed: false,
    caughtBy: null,
    file: 'shop/products.py',
    diff: ['+ Product(4, "Кружка «Пятница»", 320),'],
    log: [],
    look: '',
    screen: { label: 'Кружка «Пятница»', big: '320', tone: 'ok' },
    reached: 'В каталоге появилась четвёртая кружка. Ради таких правок конвейер и держат.',
    noticed: 'Марина увидела кружку в магазине',
    cost: 'ничего не сломалось',
    hours: 0,
  },
  {
    id: 'typo',
    name: 'Опечатка в имени',
    title: 'Покупатель сам отменяет заказ',
    flawed: true,
    caughtBy: 'lint',
    file: 'shop/orders.py',
    diff: ['+ def cancel(order_id):', '+     refund(ordr_id)'],
    log: ['F821 Undefined name `ordr_id`', '  --> shop/orders.py:41:12', '   |', '40 | def cancel(order_id):', '41 |     refund(ordr_id)', '   |            ^^^^^^^', '   |', '', 'Found 1 error.'],
    look: 'Строка со стрелкой показывает место: файл, строка 41, знак 12. Программу никто не запускал, линтер увидел имя, которого нигде нет. Тесты опечатку пропустят: на отмену заказа их ещё не написали.',
    screen: { label: 'Отменить заказ', big: 'Ошибка 500', tone: 'bad' },
    reached: 'Кто нажал «Отменить заказ», увидел ошибку. Остальной магазин работает, поэтому хватились не сразу.',
    noticed: 'к вечеру, когда Марине позвонили девять человек',
    cost: 'заказы отменяли руками, правку чинили срочно',
    hours: 3,
  },
  {
    id: 'discount',
    name: 'Неверная скидка',
    title: 'Упростил расчёт скидки',
    flawed: true,
    caughtBy: 'test',
    file: 'shop/orders.py',
    diff: ['- return price - price * percent // 100', '+ return price - percent'],
    log: [
      bar('test session starts'),
      'platform linux -- Python 3.14.2, pytest-9.2.0, pluggy-1.6.0',
      `rootdir: ${WORK_DIR}`,
      'collected 12 items',
      '',
      'tests/test_orders.py ...F........                                        [100%]',
      '',
      bar('FAILURES'),
      bar('test_total_with_discount', '_'),
      '',
      '    def test_total_with_discount():',
      '>       assert total(1000, 10) == 900',
      'E       assert 990 == 900',
      'E        +  where 990 = total(1000, 10)',
      '',
      'tests/test_orders.py:14: AssertionError',
      bar('short test summary info'),
      'FAILED tests/test_orders.py::test_total_with_discount - assert 990 == 900',
      bar('1 failed, 11 passed in 68.41s (0:01:08)'),
    ],
    look: 'Смотри на строки с буквой `E`: программа посчитала 990, а тест ждал 900. Линтеру тут придраться не к чему: написано без ошибок, неверен сам расчёт.',
    screen: { label: 'Заказ на 1000, скидка 10 %', big: 'К оплате 990', tone: 'bad' },
    reached: 'Касса просит 990 вместо 900. Сайт не падает и ни на что не жалуется.',
    noticed: 'через сутки, по письму покупателя',
    cost: '64 людям вернули разницу вручную',
    hours: 6,
  },
  {
    id: 'password',
    name: 'Пароль в коде',
    title: 'Письма идут с нового ящика',
    flawed: true,
    caughtBy: 'leaks',
    file: 'shop/mail.py',
    diff: ['+ MAIL_PASSWORD = "uchebnyj-parol-4821"'],
    log: [
      'Finding:     MAIL_PASSWORD = "REDACTED"',
      'Secret:      REDACTED',
      'RuleID:      generic-api-key',
      'Entropy:     4.142664',
      'File:        shop/mail.py',
      'Line:        8',
      `Commit:      ${COMMIT}`,
      'Author:      Ilya',
      'Email:       ilya@shop.example',
      'Date:        2027-03-16T10:04:11Z',
      `Fingerprint: ${COMMIT}:shop/mail.py:generic-api-key:8`,
      '',
      'WRN leaks found: 1',
    ],
    look: '`File` и `Line` говорят, где лежит пароль, а сам он спрятан словом `REDACTED`. Правка уже попала в Git, поэтому пароль всё равно меняют. Чтобы успеть раньше, такую же проверку ставят на ноутбук, до коммита.',
    screen: { label: 'Магазин', big: 'Всё как обычно', tone: 'quiet' },
    reached: 'Покупатели ничего не заметили. Но пароль от почты теперь лежит внутри образа, и его прочитает каждый, кто этот образ скачает.',
    noticed: 'через месяц, случайно',
    cost: 'пароль сменили везде и искали, кто им пользовался',
    hours: 4,
  },
  {
    id: 'library',
    name: 'Дырявая библиотека',
    title: 'Читаем цены поставщика из файла',
    flawed: true,
    caughtBy: 'scan',
    file: 'requirements.txt',
    diff: ['+ PyYAML==5.3.1'],
    log: [
      'Python (python-pkg)',
      '===================',
      'Total: 1 (HIGH: 0, CRITICAL: 1)',
      '',
      ...boxTable(
        ['Library', 'Vulnerability', 'Severity', 'Status', 'Installed Version', 'Fixed Version', 'Title'],
        [
          ['PyYAML (METADATA)', 'CVE-2020-14343', 'CRITICAL', 'fixed', '5.3.1', '5.4', 'PyYAML: incomplete fix for CVE-2020-1747'],
          ['', '', '', '', '', '', 'https://avd.aquasec.com/nvd/cve-2020-14343'],
        ],
      ),
    ],
    look: 'Смотри на `Fixed Version`: дыру закрыли в версии 5.4, значит, в `requirements.txt` нужна она или новее. Код Ильи верный, беда приехала с чужой библиотекой. Таблица широкая, её можно прокрутить вбок.',
    screen: { label: 'Магазин', big: 'Всё как обычно', tone: 'quiet' },
    reached: 'Покупатели ничего не заметили. Но кто пришлёт магазину особый файл с ценами, тот может выполнить на сервере свою команду.',
    noticed: 'через две недели, из новостей о взломах',
    cost: 'обновляли ночью и два дня читали журналы, не заходил ли кто',
    hours: 8,
  },
  {
    id: 'setting',
    name: 'Забытая настройка',
    title: 'Доставка курьером',
    flawed: true,
    caughtBy: 'staging',
    file: 'app.py',
    diff: ['+ DELIVERY_URL = os.environ["DELIVERY_URL"]'],
    log: crash('staging'),
    look: 'Читай снизу: последняя строка называет причину. Программа ищет настройку `DELIVERY_URL`, а на сервере её нет. Тесты этого не видят: они запускают куски программы, а целиком её впервые запустил staging.',
    screen: { label: 'shop.example', big: '502 Bad Gateway', tone: 'bad' },
    reached: 'Новая версия упала при запуске, а старую уже остановили. Лежит весь магазин.',
    noticed: 'сразу, позвонили все',
    cost: '12 минут без единого заказа, пока возвращали 1.4.2',
    hours: 2,
  },
  {
    id: 'slow',
    name: 'Медленный каталог',
    title: 'Звёздочки у каждой кружки',
    flawed: true,
    caughtBy: null,
    file: 'shop/products.py',
    diff: ['+ for product in products:', '+     product.stars = ask_stars(product.id)'],
    log: [],
    look: '',
    screen: { label: 'Каталог открывается', big: '4,5 секунды', tone: 'bad' },
    reached: 'Ради оценки каждой кружки программа ждёт чужой сайт, и каталог думает 4,5 секунды вместо 0,2. Ошибок нет, проверки зелёные: на staging вместо чужого сайта стоит заглушка, она отвечает мгновенно.',
    noticed: 'на графике времени ответа, больше нигде',
    cost: 'искали причину, а люди закрывали вкладку',
    hours: 5,
  },
]

const BY_ID = new Map(CHANGES.map((change) => [change.id, change]))
export const changeById = (id: ChangeId): Change => BY_ID.get(id)!
