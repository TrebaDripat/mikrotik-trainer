import { RELEASES } from '@/core/router/firmware'
import type { RosVersion } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { among, defineQuest, look, many, ok, open, orRepair, press, say, tick, type, typeOwn } from '../engine/steps'
import type { Ctx, QuestDef } from '../engine/types'

const strong = (text: string) => text.length >= 8

const copies = among('win:files/file', ({ config }) => config.files.filter((file) => file.type === 'backup'), (file) =>
  file.encrypted ? null : { fix: 'remove', text: 'Эта копия не зашифрована: в ней открытым текстом лежат все пароли роутера. Удали её красным минусом и сделай новую, с паролем.' },
)

function clockMistake({ config: { ntp }, version }: Ctx): string | null {
  const field = version === 'v6' ? 'Server DNS Names' : 'NTP Servers'
  if (ntp.enabled && ntp.servers.length === 0) return `Сверка включена, но спрашивать не у кого: впиши ${PLAN.ntpServer} в ${field}.`
  if (ntp.enabled && !ntp.servers.includes(PLAN.ntpServer)) return `В ${field} стоит ${ntp.servers.join(', ')}, а нужен ${PLAN.ntpServer}. Проверь, нет ли опечатки.`
  if (!ntp.enabled && ntp.servers.length > 0) return 'Сервер вписан, но галочки Enabled нет, и часы никто не сверяет.'
  return null
}

export const careQuest = (version: RosVersion): QuestDef => {
  const v6 = version === 'v6'
  const { old, fresh } = RELEASES[version]
  const board = v6 ? 'Routerboard' : 'RouterBOARD'
  const client = v6 ? 'SNTP Client' : 'NTP Client'
  return defineQuest({
    id: 'care',
    version,
    intro: 'Сеть работает, все довольны. Дальше у админа начинается тихая часть работы: чтобы через год поломка заняла полчаса, а не выходные. Сделаем копию настроек, сверим часы и обновим роутер. Именно в таком порядке.',
    stages: [
      {
        id: 'backup',
        title: 'Копия настроек',
        why: 'Девять квестов работы лежат в одной коробочке. Сгорит блок питания или обновление пойдёт не так — и без копии всё придётся вспоминать заново.',
        goal: (ctx) => copies.good(ctx) !== undefined,
        mistake: say(copies.trouble),
        steps: [
          orRepair(open('win:files/file/btn:backup', 'backup', { title: 'Нажми Backup', text: 'Меню Files — это память роутера. Кнопка Backup складывает все настройки в один файл.' }), copies.trouble),
          type('backup', 'name', PLAN.backupName, { title: `Name: ${PLAN.backupName}`, text: 'Имя файла. В жизни к нему дописывают дату, чтобы не гадать, какая копия свежая.' }),
          typeOwn('backup', 'password', PLAN.backupPassword, { title: 'Password: закрыть копию', text: 'В копии лежат все пароли: Wi-Fi, VPN, твой собственный. Без пароля их прочитает любой, кто нашёл файл. Можно вписать и свой, от 8 символов.', tip: 'Забытый пароль от копии не восстановить. Запиши его там же, где хранишь остальные.' }, strong),
          press('make', 'dlg:backup/btn:backup', () => false, { title: 'Нажми Backup', text: 'Файл появится в списке через секунду. Роутер при этом продолжает работать.' }),
        ],
      },
      {
        id: 'download',
        title: 'Забрать копию к себе',
        why: 'Пока файл лежит только на роутере, это не копия: сгорят они вместе.',
        steps: [
          look('file', (s) => `win:files/file/row:${copies.good(s)?.id ?? ''}`, {
            title: 'Скачай её на компьютер',
            text: 'На живом роутере щёлкни по файлу правой кнопкой и выбери Download или просто перетащи его мышкой в папку. В тренажёре скачивать нечего, поэтому запомни сам приём.',
            tip: 'Если в списке есть папка flash, копию кладут в неё: всё, что лежит рядом, пропадёт при перезагрузке. Такое бывает на моделях с маленькой памятью.',
          }),
          look('date', (s) => `win:files/file/row:${copies.good(s)?.id ?? ''}`, {
            title: 'А теперь посмотри на дату',
            text: 'Creation Time: 1970 год. Батарейки для часов у роутера нет, и какой сегодня день, он не знает. На живом роутере с интернетом дата может быть верной: её примерно ставит облако MikroTik. Нам нужно точное время, поэтому следующим шагом включим сверку часов.',
          }),
        ],
      },
      {
        id: 'ntp',
        title: 'Сверить часы',
        why: 'Спросят «кто заходил на роутер в четверг вечером» — ответ в журнале. Если часы врут, он бесполезен. И сертификаты с неверной датой не проходят проверку.',
        goal: ({ config }) => config.ntp.enabled && config.ntp.servers.includes(PLAN.ntpServer),
        mistake: clockMistake,
        steps: [
          tick('ntp-client', 'enabled', true, {
            title: 'Поставь Enabled',
            text: `System > ${client}. Роутер будет сам спрашивать точное время в интернете.`,
            tip: v6 ? 'В v7 этот пункт называется NTP Client.' : 'В v6 этот пункт называется SNTP Client.',
          }),
          many('ntp-client', v6 ? 'names' : 'servers', [PLAN.ntpServer], { title: `${v6 ? 'Server DNS Names' : 'NTP Servers'}: ${PLAN.ntpServer}`, text: 'Одно имя, а за ним тысячи серверов по всему миру. Один замолчит — ответит другой.' }),
          ok('ntp-client', { title: 'Нажми OK', text: 'Ответ приходит за несколько секунд, и часы встают на место.' }),
        ],
      },
      {
        id: 'clock',
        title: 'Посмотреть на часы',
        why: 'Проверим, что роутер теперь живёт в сегодняшнем дне.',
        steps: [
          look('date', 'dlg:clock/field:date', { title: 'Дата уже сегодняшняя', text: 'System > Clock. Был 1970 год, стало сегодня.' }),
          look('zone', 'dlg:clock/field:timeZone', {
            title: 'И часовой пояс',
            text: 'Сервер присылает время по Гринвичу, а сколько прибавить, решает пояс. С галочкой Time Zone Autodetect роутер угадывает его по своему внешнему адресу.',
            tip: 'Угадал неверно — сними галочку и выбери пояс руками.',
          }),
        ],
      },
      {
        id: 'update',
        title: 'Обновить RouterOS',
        why: 'В программах находят дыры, и в RouterOS тоже. Роутер стоит на границе с интернетом, поэтому дыра в нём опаснее, чем в принтере.',
        goal: ({ config }) => config.firmware.system === 'new',
        mistake: ({ config }) => (config.firmware.system === 'downloaded' ? 'Новая версия скачана, но ещё не установлена. Она встанет при перезагрузке: System > Reboot.' : null),
        steps: [
          open('win:packages/packages/btn:check-for-updates', 'check-for-updates', { title: 'Нажми Check For Updates', text: 'System > Packages. Роутер сам сходит на сервер MikroTik и спросит, есть ли что новее.' }),
          look('channel', 'dlg:check-for-updates/field:channel', { title: 'Channel: stable', text: 'Канал — насколько свежее ты готов ставить. stable — обычный выбор. long-term меняется реже, только важные исправления. testing и development в офис не ставят.' }),
          look('versions', 'dlg:check-for-updates/field:latest', { title: `Было ${old}, есть ${fresh}`, text: 'Installed Version — что стоит сейчас, Latest Version — что предлагают. Внизу подсказка: New version is available.' }),
          look('changelog', 'dlg:check-for-updates/field:changelog', {
            title: 'Прочитай список изменений',
            text: 'Что исправили и что поменялось. Ищи то, чем пользуется твоя сеть: wifi, bridge, l2tp, wireguard. Нашлось что-то тревожное — отложи обновление и почитай форум.',
            tip: 'Обновляют вечером или в выходной и только с копией в кармане. Она у тебя уже есть.',
          }),
          {
            id: 'install',
            title: 'Нажми Download&Install',
            text: 'Роутер скачает версию, перезагрузится и проснётся уже с ней. В тренажёре это мгновенно, в жизни — несколько минут без интернета.',
            tip: 'Пока он устанавливает, питание не выдёргивай.',
            // Скачанное отдельной кнопкой устанавливает перезагрузка.
            target: (s) => (s.config.firmware.system === 'downloaded' ? 'dlg:reboot/btn:ok' : 'dlg:check-for-updates/btn:download-install'),
            action: { do: 'click' },
            done: () => false,
          },
        ],
      },
      {
        id: 'boot',
        title: 'Обновить загрузчик',
        why: 'Загрузчик — маленькая программа, которая будит роутер и запускает RouterOS. Новый приехал вместе с системой, но сам себя не ставит. Про него забывают чаще всего.',
        goal: ({ config }) => config.firmware.boot === 'new',
        steps: [
          { ...look('compare', 'dlg:routerboard/field:upgrade', { title: 'Сравни два числа', text: `System > ${board}. Current Firmware — ${old}, работает сейчас. Upgrade Firmware — ${fresh}, ждёт своей очереди. Разные числа — есть что делать.` }), done: (s, stepId) => s.confirmed.has(stepId) || s.config.firmware.boot !== 'old' },
          press('upgrade', 'dlg:routerboard/btn:upgrade', ({ config }) => config.firmware.boot !== 'old', { title: 'Нажми Upgrade', text: 'Новый загрузчик встанет в очередь. На живом роутере WinBox переспросит, точно ли обновлять.' }),
          look('waiting', 'dlg:routerboard/field:current', { title: `Current Firmware всё ещё ${old}`, text: 'Кнопка нажата, а число не изменилось. Это не сбой: загрузчик работает только в момент включения, поэтому нужна ещё одна перезагрузка.' }),
          ok('reboot', { title: 'System > Reboot и Yes', text: 'Вторая перезагрузка за вечер. Первая поставила RouterOS, эта запустит новый загрузчик.' }),
        ],
      },
      {
        id: 'check',
        title: 'Убедиться, что всё на месте',
        why: 'Обновление заканчивается не кнопкой, а проверкой.',
        steps: [look('same', 'dlg:routerboard/field:current', { title: 'Числа одинаковые', text: `Current и Upgrade Firmware показывают ${fresh}. На живом роутере после этого открывают сайт, проверяют Wi-Fi и VPN и только потом идут домой.` })],
      },
    ],
    outro: [
      'Порядок всегда один: копия, скачать её к себе, обновление, загрузчик, проверка.',
      'Копию делают перед каждой большой правкой и потом ещё раз, когда всё заработало. Заведи папку, где лежат копии всех твоих роутеров с датами.',
      'Файл backup возвращают на тот же самый роутер. На другую модель он не подходит: для переезда делают текстовую выгрузку настроек, а это уже консоль.',
      'Раз в месяц загляни в Check For Updates. Если обновление закрывает дыру, ставь его в ближайший вечер.',
      'Верное время нужно не только журналу: без него не работают расписание, проверка сертификатов и часть VPN.',
    ],
    compare: [
      { task: 'Сверка часов', v6: 'System > SNTP Client, поле Server DNS Names', v7: 'System > NTP Client, поле NTP Servers' },
      { task: 'Как понять, что часы сверены', v6: 'Заполнено Last Update From', v7: 'Status: synchronized' },
      { task: 'Каналы обновления', v6: 'Есть ещё upgrade: он ведёт на v7', v7: 'long-term, stable, testing, development' },
      { task: 'Список пакетов', v6: 'Система разрезана на части: dhcp, ppp, wireless', v7: 'Один routeros и дополнения' },
    ],
  })
}
