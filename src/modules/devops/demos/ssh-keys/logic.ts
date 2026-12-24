import { SHOP } from '@/core/shell/shop'

/** Вход по SSH - это четыре двери подряд. Ответ программы говорит, у какой остановились. */
export interface World {
  /** Экран перед сервером: пускает ли он на порт 22. */
  firewall: 'open' | 'closed'
  /** Служба ssh, которая слушает этот порт. */
  service: 'up' | 'down'
  /** Что записано о сервере в known_hosts: знаком, впервые или отпечаток уже другой. */
  host: 'known' | 'new' | 'changed'
  /** Права закрытого ключа на ноутбуке. */
  mode: '600' | '644'
  /** Открытый ключ лежит в authorized_keys на сервере. */
  placed: boolean
}
export const FINE: World = { firewall: 'open', service: 'up', host: 'known', mode: '600', placed: true }

export type Door = 'port' | 'host' | 'key' | 'server'
export const DOORS: readonly { id: Door; ask: string }[] = [
  { id: 'port', ask: 'Порт 22 отвечает?' },
  { id: 'host', ask: 'Сервер тот самый?' },
  { id: 'key', ask: 'Мой ключ годится?' },
  { id: 'server', ask: 'Сервер меня знает?' },
]

export interface Repair {
  /** Что сделать; code - это команда или ответ, её печатают моноширинным. */
  label: string
  code?: true
  where: string
  world: World
}
export interface Answer {
  /** Дверь, у которой остановились; null - вошли. */
  stopped: Door | null
  lines: string[]
  means: string
  repair: Repair | null
}

const { ip, user, name } = SHOP.server
/** Отпечатки выдуманные. */
const FINGERPRINT = 'SHA256:4mTz8vYkQ1sLr7Wc0JxNfPb2HgUeDa9RiOq5MtXyKwE'
const KEY_FILE = '/home/dev/.ssh/id_ed25519'
const FRAME = '@'.repeat(59)
const DENIED = `${user}@${ip}: Permission denied (publickey).`

export function attempt(world: World): Answer {
  if (world.firewall === 'closed')
    return {
      stopped: 'port',
      lines: [`ssh: connect to host ${ip} port 22: Connection timed out`],
      means: 'Пара минут тишины, потом это. Пакеты пропадают по дороге: порт закрыт экраном, адрес не тот или сервер выключен. До ключей дело не дошло.',
      repair: { label: 'Открыть порт 22', where: 'в панели хостинга: через SSH туда не попасть', world: { ...world, firewall: 'open' } },
    }
  if (world.service === 'down')
    return {
      stopped: 'port',
      lines: [`ssh: connect to host ${ip} port 22: Connection refused`],
      means: 'Ответ пришёл сразу. Машина жива, но порт 22 никто не слушает: служба `ssh` выключена или переехала на другой порт.',
      repair: { label: 'sudo systemctl start ssh', code: true, where: 'на сервере, через консоль в панели хостинга', world: { ...world, service: 'up' } },
    }
  if (world.host === 'new')
    return {
      stopped: 'host',
      lines: [`The authenticity of host '${ip} (${ip})' can't be established.`, `ED25519 key fingerprint is ${FINGERPRINT}.`, 'This key is not known by any other names.', 'Are you sure you want to continue connecting (yes/no/[fingerprint])?'],
      means: 'Это не ошибка. Сервер для ноутбука новый, и он показывает его отпечаток. Сверь с тем, что дал хостинг, и ответь `yes`: дальше ноутбук сверяет сам.',
      repair: { label: 'yes', code: true, where: 'в ответ на вопрос', world: { ...world, host: 'known' } },
    }
  if (world.host === 'changed')
    return {
      stopped: 'host',
      lines: [FRAME, '@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @', FRAME, 'IT IS POSSIBLE THAT SOMEONE IS DOING SOMETHING NASTY!', '…', 'Host key verification failed.'],
      means: 'Адрес прежний, а ключ сервера другой. Чаще всего сервер переустановили, но так же выглядит и подмена. Сначала спроси, потом забывай старый отпечаток.',
      repair: { label: `ssh-keygen -R ${ip}`, code: true, where: 'на ноутбуке, когда точно знаешь, что сервер переустановили', world: { ...world, host: 'new' } },
    }
  if (world.mode === '644')
    return {
      stopped: 'key',
      lines: [FRAME, '@         WARNING: UNPROTECTED PRIVATE KEY FILE!          @', FRAME, `Permissions 0644 for '${KEY_FILE}' are too open.`, 'It is required that your private key files are NOT accessible by others.', 'This private key will be ignored.', `Load key "${KEY_FILE}": bad permissions`, DENIED],
      means: 'Закрытый ключ может прочитать любой, кто работает на твоём компьютере, и `ssh` отказывается его брать. А без ключа сервер не пускает.',
      repair: { label: 'chmod 600 ~/.ssh/id_ed25519', code: true, where: 'на ноутбуке', world: { ...world, mode: '600' } },
    }
  if (!world.placed)
    return {
      stopped: 'server',
      lines: [DENIED],
      means: 'До сервера дошли, ключ показали, а в `authorized_keys` его открытой половины нет. Для сервера ты чужой.',
      repair: { label: 'Дописать id_ed25519.pub на сервер', where: 'через панель хостинга или того, кто уже входит', world: { ...world, placed: true } },
    }
  return {
    stopped: null,
    lines: ['Last login: Mon Mar 15 17:42:10 2027 from 203.0.113.25', `${user}@${name}:~$`],
    means: `Четыре двери позади. Всё, что ты теперь набираешь, выполняет сервер: об этом говорит \`${name}\` в приглашении.`,
    repair: null,
  }
}

export type DoorState = 'passed' | 'stopped' | 'ahead'
export function doorState(door: Door, stopped: Door | null): DoorState {
  if (stopped === null) return 'passed'
  const [here, wall] = [door, stopped].map((id) => DOORS.findIndex((item) => item.id === id)) as [number, number]
  return here < wall ? 'passed' : here === wall ? 'stopped' : 'ahead'
}
