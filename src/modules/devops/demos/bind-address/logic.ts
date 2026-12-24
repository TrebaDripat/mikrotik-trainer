/** Порт 8080 на сервере магазина: где слушает программа, кого пускает экран и кто в итоге достучится. */
export type Bind = 'none' | 'local' | 'all'
export type Wall = 'everyone' | 'neighbors' | 'nobody'
export type Who = 'buyer' | 'neighbor' | 'self'
export type Reach = 'ok' | 'refused' | 'timeout'

export const VISITORS = [
  { id: 'buyer', name: 'Покупатель', from: 'из интернета' },
  { id: 'neighbor', name: 'Соседний сервер', from: '10.0.0.12' },
  { id: 'self', name: 'Сам сервер', from: 'curl на нём же' },
] as const satisfies readonly { id: Who; name: string; from: string }[]

/** Экран стоит на входе в сервер. Сам с собой сервер говорит мимо него. */
export const passes = (who: Who, wall: Wall) => who === 'self' || wall === 'everyone' || (wall === 'neighbors' && who === 'neighbor')

/** Сначала решает экран: чужую посылку он выбрасывает молча. Потом машина смотрит, ждёт ли кто-нибудь на этом адресе. */
export function reach(who: Who, bind: Bind, wall: Wall): Reach {
  if (!passes(who, wall)) return 'timeout'
  return bind === 'all' || (bind === 'local' && who === 'self') ? 'ok' : 'refused'
}

/** Что видит клиент: слова настоящих программ. */
export const ANSWER: Record<Reach, { text: string; when: string }> = {
  ok: { text: 'HTTP/1.1 200 OK', when: 'ответили сразу' },
  refused: { text: 'Connection refused', when: 'отказали сразу' },
  timeout: { text: 'Connection timed out', when: 'тишина' },
}

/** Ответ sudo ss -tlnp | grep 8080. null - пусто. */
export const SOCKET: Record<Bind, string | null> = {
  none: null,
  local: 'LISTEN 0 4096 127.0.0.1:8080 0.0.0.0:* users:(("python3",pid=815,fd=3))',
  all: 'LISTEN 0 4096 0.0.0.0:8080 0.0.0.0:* users:(("python3",pid=815,fd=3))',
}

/** Ответ sudo ufw status | grep 8080. null - порта нет в списке. */
export const RULE: Record<Wall, string | null> = {
  everyone: '8080/tcp  ALLOW  Anywhere',
  neighbors: '8080/tcp  ALLOW  10.0.0.0/24',
  nobody: null,
}

const SAID: Record<Bind, Record<Wall, string>> = {
  none: {
    everyone: 'Отказ получают все, даже сам сервер. Так выглядит программа, которая не запущена: машина жива, а окошко пустое.',
    neighbors: 'Сам сервер и сосед получают отказ: окошко пустое. Покупателя остановил экран, и он ждёт в тишине.',
    nobody: 'Снаружи тишина, и по ней не понять, запущена ли программа. Правду знает только сам сервер: там отказ. Поэтому проверять начинают с него.',
  },
  local: {
    everyone: 'Экран пропустил всех, но на внешнем адресе никого: отказ сразу. Программа слышит только своих. Для магазина это верно, покупателей к ней приводит `nginx`.',
    neighbors: 'Сосед прошёл экран и получил отказ, покупатель застрял у экрана. Ошибки разные, хотя программа одна и та же.',
    nobody: 'Два замка сразу: программа слушает только своих, и экран закрыт. Так и держат базу.',
  },
  all: {
    everyone: 'Достучались все, и роботы тоже смогут. Так открывают только вход для покупателей: порты 80 и 443 у `nginx`.',
    neighbors: 'Программа ждёт всех, а кого пустить, решает экран. Так делают, когда магазин живёт на нескольких серверах.',
    nobody: 'Программа открыта всем, спасает её один экран. Выключат его на минуту, и она окажется на улице.',
  },
}
export const verdict = (bind: Bind, wall: Wall) => SAID[bind][wall]
