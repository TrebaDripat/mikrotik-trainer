import { addressKind, type AddressKind } from '@/shared/net/ip'
import { cx } from '@/shared/cx'

const LOOK: Record<AddressKind, { className: string; title: string }> = {
  private: { className: 'bg-[#d3dbdf] text-ink', title: 'Серый адрес: работает только внутри своей сети' },
  public: { className: 'bg-paper text-ink ring-[1.5px] ring-inset ring-ink', title: 'Белый адрес: виден из интернета' },
  'link-local': { className: 'bg-bad-soft text-bad', title: 'Адрес-заглушка: устройство не дождалось DHCP' },
  broadcast: { className: 'bg-tape-soft text-ink ring-1 ring-inset ring-ink/30', title: 'Крик на всю сеть: получат все' },
  unspecified: { className: 'bg-sunken text-ink-2 ring-1 ring-inset ring-line', title: 'Адреса ещё нет' },
  loopback: { className: 'bg-sunken text-ink-2', title: 'Адрес самого себя' },
}

/**
 * IP-адрес. Серый адрес нарисован серым, белый - белым: жаргон админов виден буквально.
 * port и mask дописываются как есть: 203.0.113.10:8080, 192.168.88.1/24.
 */
export function AddressChip({ ip, port, mask, className }: { ip: string; port?: string | number; mask?: number; className?: string }) {
  const look = LOOK[addressKind(ip)]
  return (
    <span title={look.title} className={cx('inline-block rounded px-1.5 py-0.5 font-mono text-[0.92em] leading-snug font-medium whitespace-nowrap', look.className, className)}>
      {ip}
      {mask !== undefined && `/${mask}`}
      {port !== undefined && port !== '' && `:${port}`}
    </span>
  )
}
