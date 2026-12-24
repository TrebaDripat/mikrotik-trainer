import { PLAN } from '@/shared/net/plan'

export type Mode = 'plain' | 'vpn'
/** Где сейчас пакет: номера стоят в порядке дороги. */
export const PLACES = ['phone', 'isp', 'router', 'camera'] as const
export type Place = (typeof PLACES)[number]

export interface Envelope {
  from: string
  to: string
}

export interface Step {
  at: Place
  inner: Envelope
  /** Внешний конверт. null - пакет едет без него. */
  outer: Envelope | null
  lost?: boolean
  text: string
}

const OUTSIDE = PLAN.outsideAddress
const CAMERA = PLAN.cameraAddress
const outer: Envelope = { from: OUTSIDE, to: PLAN.wanAddress }
const ask: Envelope = { from: PLAN.vpnClient, to: CAMERA }
const answer: Envelope = { from: CAMERA, to: PLAN.vpnClient }

const STEPS: Record<Mode, Step[]> = {
  plain: [
    { at: 'phone', inner: { from: OUTSIDE, to: CAMERA }, outer: null, text: 'Телефон просит камеру по её серому адресу. Конверт один, на нём так и написано.' },
    { at: 'isp', inner: { from: OUTSIDE, to: CAMERA }, outer: null, lost: true, text: 'Такие адреса повторяются в тысячах чужих сетей, и дороги к ним в интернете нет. Провайдер выбросил пакет.' },
  ],
  vpn: [
    { at: 'phone', inner: ask, outer: null, text: 'В туннеле у телефона свой адрес. От его имени он и пишет камере.' },
    { at: 'phone', inner: ask, outer, text: 'Приложение VPN зашифровало пакет и положило в другой. Снаружи теперь белый адрес офиса.' },
    { at: 'isp', inner: ask, outer, text: 'Провайдер читает внешний конверт. Белый адрес ему понятен, он несёт пакет в офис.' },
    { at: 'router', inner: ask, outer: null, text: 'Роутер снял внешний конверт и расшифровал пакет. Внутри адрес камеры, а это уже его сеть.' },
    { at: 'camera', inner: ask, outer: null, text: 'Камера получила обычный пакет. О туннеле она ничего не знает.' },
    { at: 'router', inner: answer, outer: { from: outer.to, to: outer.from }, text: 'Ответ едет так же: роутер кладёт его в свой конверт и отправляет телефону.' },
  ],
}

export const stepsOf = (mode: Mode): Step[] => STEPS[mode]

export interface Seen extends Envelope {
  content: string
}

/** Что прочитает провайдер на этом шаге. null - пакет до него ещё не доехал. Однажды увидев, он уже знает. */
export function seenByIsp(mode: Mode, index: number): Seen | null {
  const step = STEPS[mode].slice(0, index + 1).findLast((one) => one.at === 'isp')
  if (!step) return null
  return { ...(step.outer ?? step.inner), content: step.outer ? 'шифр, прочитать нельзя' : 'запрос к камере, открытым текстом' }
}
