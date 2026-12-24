import { catalogOpens, certText, certUntil, enableUnit, orderSaves, pageOpens, passTime, reboot, reloadUnit, shopServer, START, stopUnit, text, withFiles, type Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const CERT = '/etc/letsencrypt/live/shop.example/fullchain.pem'

/** Сертификат получили в декабре на 90 дней. В феврале, до продления, таймер выключили и забыли. Вчера вечером срок вышел. */
function start(): Machine {
  const until = START - 15 * HOUR
  const shop = withFiles(shopServer(), { [CERT]: text(certText(until - 90 * DAY, until), { days: 90 }) })
  const { m: served } = reloadUnit({ ...shop, now: START - 40 * DAY }, 'nginx')
  const { m: stopped } = stopUnit({ ...served, now: START - 35 * DAY }, 'certbot.timer')
  return { ...enableUnit(stopped, 'certbot.timer', false).m, now: START }
}

/** Обойдётся ли в следующий раз без человека: перезагружаем сервер за десять дней до срока и ждём сутки. */
function renewsItself(m: Machine): boolean {
  const until = certUntil(m, CERT) ?? 0
  const soon = reboot({ ...m, now: until - 10 * DAY })
  return (certUntil(passTime(soon, soon.now + DAY).m, CERT) ?? 0) > until
}

export const work: FixDef<Machine> = {
  id: 'cert-expired',
  kind: 'fix',
  start,
  known: ['Красную страницу видят все: и с телефона, и с компьютера.', 'Вчера днём магазин открывался.', 'Новых версий не выкатывали, сервер не перезагружали.'],
  checks: [
    { text: 'Магазин открывается без предупреждения', ok: pageOpens },
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Заказ сохраняется', ok: orderSaves },
  ],
  careless: (m) => (renewsItself(m) ? null : 'Сертификат новый, но продлить его в следующий раз некому: `certbot.timer` выключен. Через два месяца красная страница вернётся. Включи его, и чтобы он пережил перезагрузку.'),
  hints: [
    'Браузер жалуется не на магазин, а на его сертификат. Спроси причину словами: `curl -I https://shop.example`.',
    'Срок вышел вчера вечером. Что лежит на диске, покажет `sudo certbot certificates`. Продлевать сертификат должен был таймер: `systemctl status certbot.timer`.',
    'Продли: `sudo certbot renew`. `nginx` держит старый сертификат в памяти, поэтому следом `sudo systemctl reload nginx`. И верни таймер: `sudo systemctl enable --now certbot.timer`.',
  ],
  debrief: {
    cause: 'Сертификат выдают на срок, и вчера вечером он вышел. Продлить его должен был `certbot.timer`, но 9 февраля таймер выключили и обратно не включили. Магазин всё это время был здоров: браузер отказался верить просроченному документу.',
    path: [
      'Узнай причину словами: `curl -I https://shop.example` отвечает `certificate has expired`.',
      'Посмотри срок: `sudo certbot certificates`, там стоит `INVALID: EXPIRED`.',
      'Найди, кто должен был продлить: `systemctl status certbot.timer`. Он `inactive` и `disabled`, и видно, с какого дня.',
      'Продли, дай `nginx` перечитать файл и включи таймер: `sudo certbot renew`, `sudo systemctl reload nginx`, `sudo systemctl enable --now certbot.timer`.',
    ],
    prevent: 'За сроком пусть следит не человек: проверка раз в день предупреждает, когда до конца осталось меньше двух недель. А чтобы новый сертификат сразу доходил до покупателей, в `/etc/letsencrypt/renewal-hooks/deploy` кладут скрипт с командой `systemctl reload nginx`.',
    lesson: 'domain-cert',
  },
  solution: ['curl -I https://shop.example', 'sudo certbot renew', 'sudo systemctl reload nginx', 'sudo systemctl enable --now certbot.timer'],
}
