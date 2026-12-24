import { parseIp } from '@/shared/net/ip'
import { cx } from '@/shared/cx'
import { AddressChip } from '@/shared/ui'

/** Значение из данных сценария: адрес рисуется серым или белым, MAC моноширинным, слова как есть. */
export function Value({ text, className }: { text: string; className?: string }) {
  const [ip = '', port] = text.split(':')
  if (parseIp(ip) !== null) return <AddressChip ip={ip} port={port} className={cx('text-sm!', className)} />
  const machine = /^[0-9]+$/.test(text) || /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(text)
  return <span className={cx(machine ? 'font-mono text-sm' : 'font-semibold', className)}>{text}</span>
}
