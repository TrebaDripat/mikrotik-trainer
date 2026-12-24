/**
 * Две задачи Ansible правят один и тот же файл. shell каждый раз выполняет команду, lineinfile сверяет строку
 * и меняет её, только если она другая.
 */
export const PATH = '/etc/nginx/conf.d/shop.conf'
/** Этой настройки нет в стандартном nginx.conf, поэтому первая строка в conf.d ни с чем не спорит. */
export const LINE = 'client_max_body_size 10m;'
/** Так строка выглядит после того, как её поменяли руками на сервере. */
export const BY_HAND = 'client_max_body_size 1m;'

export type Module = 'shell' | 'lineinfile'
export type Answer = 'changed' | 'ok'
export interface Side {
  file: string[]
  /** Ответы Ansible по запускам: первый слева. */
  answers: Answer[]
}
export type Bench = Record<Module, Side> & {
  /** Сколько раз запускали после последней ручной правки. */
  runs: number
  /** Файл уже правили руками. */
  touched: boolean
}

export const MODULES: readonly { id: Module; title: string; task: string[] }[] = [
  { id: 'shell', title: '«Допиши строку»', task: ['ansible.builtin.shell:', `  echo "${LINE}" >> ${PATH}`] },
  { id: 'lineinfile', title: '«Строка должна быть такой»', task: ['ansible.builtin.lineinfile:', `  path: ${PATH}`, '  regexp: ^client_max_body_size', `  line: ${LINE}`] },
]

const ours = (line: string) => line.startsWith('client_max_body_size')

/** Один запуск одной задачи. */
export function runTask(module: Module, { file, answers }: Side): Side {
  const append = { file: [...file, LINE], answers: [...answers, 'changed' as const] }
  if (module === 'shell') return append
  const at = file.findLastIndex(ours)
  if (at < 0) return append
  return file[at] === LINE ? { file, answers: [...answers, 'ok'] } : { file: file.with(at, LINE), answers: [...answers, 'changed'] }
}

export const runAll = (bench: Bench): Bench => ({ ...bench, runs: bench.runs + 1, shell: runTask('shell', bench.shell), lineinfile: runTask('lineinfile', bench.lineinfile) })

const FRESH: Side = { file: ['# настройки магазина'], answers: [] }
/** Картинка открывается после первого запуска: файлы ещё одинаковые. */
export const START: Bench = runAll({ shell: FRESH, lineinfile: FRESH, runs: 0, touched: false })

/** Кто-то зашёл на сервер, оставил в файле одну строку и поменял в ней слово. */
export function touchByHand(bench: Bench): Bench {
  const fixed = ({ file, answers }: Side): Side => ({ file: [...file.filter((line) => !ours(line)), BY_HAND], answers })
  return { shell: fixed(bench.shell), lineinfile: fixed(bench.lineinfile), runs: 0, touched: true }
}

/** Ответ nginx -t: вторую такую же настройку он не принимает. null - файл в порядке. */
export function nginxError(file: string[]): string | null {
  const second = file.findIndex((line, index) => ours(line) && file.findIndex(ours) < index)
  return second < 0 ? null : `[emerg] "client_max_body_size" directive is duplicate in ${PATH}:${second + 1}`
}

export function told({ shell, runs, touched }: Bench): string {
  if (touched && runs === 0) return 'Кто-то зашёл на сервер и поменял `10m` на `1m`. Теперь оба файла не такие, как описано. Запусти плейбук.'
  if (touched && runs === 1) return '`lineinfile` нашёл чужую строку и вернул `10m`. `shell` дописал свою рядом с чужой, строк стало две, и такие настройки nginx не примет.'
  if (runs === 1) return 'После первого запуска файлы одинаковые, и оба раза ответ `changed`. Разница появится дальше: запусти ещё раз.'
  if (runs === 2) return '`shell` дописал строку снова: он не смотрит, есть ли она уже. nginx такие настройки не примет и после перезагрузки сервера не поднимется. `lineinfile` увидел, что всё как надо, и ответил `ok`.'
  return `У \`shell\` строк уже ${shell.file.filter(ours).length}, и каждый раз \`changed\`. \`lineinfile\` отвечает \`ok\`, сколько ни запускай. Это и называют идемпотентностью.`
}
