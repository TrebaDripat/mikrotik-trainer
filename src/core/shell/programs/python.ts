import type { Program } from '../types'
import { portOwner } from './nginx'

/** python3 -m http.server раздаёт папку, в которой запущен: порт 8000 и все адреса, если не сказано иначе. */
export function servingAt(command: string): { ip: string; port: number } {
  const words = command.split(/\s+/)
  const at = words.findIndex((word) => word === '--bind' || word === '-b')
  return { ip: at < 0 ? '0.0.0.0' : (words[at + 1] ?? '0.0.0.0'), port: Number(words.find((word, index) => /^\d+$/.test(word) && index !== at + 1) ?? 8000) }
}

const failed = (message: string) => ({ ok: false, status: '1/FAILURE', log: ['Traceback (most recent call last):', '  File "<frozen runpy>", line 198, in _run_module_as_main', message] })

export const httpServer: Program = {
  match: (command) => /\bpython3? -m http\.server\b/.test(command),
  start: (m, { command, user }) => {
    const { ip, port } = servingAt(command)
    if (port < 1024 && user !== 'root') return failed('PermissionError: [Errno 13] Permission denied')
    if (portOwner(m, port)) return failed('OSError: [Errno 98] Address already in use')
    // Строку «Serving HTTP on …» Python держит в буфере и в журнал службы не отдаёт: видна она только в терминале.
    return { ok: true, log: [], ports: [{ proto: 'tcp', ip, port }], mem: 19 }
  },
}
