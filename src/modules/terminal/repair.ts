import { catalogOpens, isUp, orderSaves, pageOpens, type Machine } from '@/core/shell'
import type { Check } from '@/shared/bench'

/** Общее для поломок сервера: проверки глазами покупателя и замечания о вредном ремонте. */

export const PAGE: Check<Machine> = { text: 'Главная страница открывается', ok: pageOpens }
export const CATALOG: Check<Machine> = { text: 'Каталог открывается', ok: catalogOpens }
export const ORDER: Check<Machine> = { text: 'Заказ сохраняется', ok: orderSaves }
export const LETTERS: Check<Machine> = { text: 'Письма о заказах уходят', ok: (m) => isUp(m, 'shop-worker') }

const OURS = /^\/(opt\/shop|var\/www\/shop|etc\/shop|etc\/nginx)(\/|$)/

/** Работает, но дверь осталась открытой: права для всех, пароль на виду, программа от root. */
export function leftOpen(m: Machine): string | null {
  if (m.procs.some((proc) => /(app|worker)\.py/.test(proc.command) && proc.user === 'root')) return 'Программа запущена от `root`: через дыру в ней возьмут весь сервер. Пусть её запускает служба под именем `shop`.'
  const [loose] = Object.entries(m.disk).find(([path, node]) => node.kind !== 'link' && (node.mode & 0o002) !== 0 && OURS.test(path)) ?? []
  if (loose) return `На \`${loose}\` стоят права, с которыми его перепишет любая программа на сервере. Файлам хватает \`644\`, папкам \`755\`.`
  const env = m.disk['/etc/shop/app.env']
  if (env && (env.mode & 0o004) !== 0) return 'Файл `/etc/shop/app.env` теперь читает кто угодно, а внутри пароль от базы. Верни ему `640`.'
  return null
}
