import { completeKubectl, kubectl, kubectlManual } from '@/core/cluster/kubectl'
import { fromBase64, toBase64 } from '@/core/cluster/units'
import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { FS_TEXT, isError, readFile } from '../fs'
import type { Command } from '../types'

/** Разговор с кластером. Сам kubectl живёт рядом с движком, в core/cluster/kubectl. */
export const topic = 'Кластер Kubernetes'

const base64Manual: Manual = {
  about: 'записывает что угодно буквами и цифрами и читает обратно; это не шифр',
  flags: { '-d': 'прочитать обратно', '--decode': 'прочитать обратно', '-w': 'сколько знаков в строке; 0 — всё одной строкой' },
  takes: ['-w'],
  args: ['какой файл'],
}
/** Нужна рядом с kubectl: значения секретов он показывает в этой записи. */
const base64: Command = {
  manual: base64Manual,
  run: (ctx) => {
    const opts = parseArgs(ctx, base64Manual)
    if (isResult(opts)) return opts
    const [path] = opts.rest
    const file = path && path !== '-' ? readFile(ctx.m, path, ctx.user) : null
    if (isError(file)) return { err: `base64: ${path}: ${FS_TEXT[file]}\n`, code: 1 }
    const text = file ? file.text : ctx.stdin
    if (text === null) return notHere('base64 без файла ждал бы ввода: передай ему что-нибудь через трубу')
    if (!opts.has('-d', '--decode')) {
      const width = Number(opts.get('-w') ?? 76)
      const lines = width > 0 ? (toBase64(text).match(new RegExp(`.{1,${width}}`, 'g')) ?? []).map((line) => `${line}\n`) : [toBase64(text)]
      return { out: lines.join('') }
    }
    try {
      return { out: fromBase64(text) }
    } catch {
      return { err: 'base64: invalid input\n', code: 1 }
    }
  },
}

export const commands: Record<string, Command> = {
  kubectl: { pkg: 'kubectl', manual: kubectlManual, complete: completeKubectl, run: kubectl },
  base64,
}
