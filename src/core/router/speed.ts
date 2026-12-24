/** Скорость, как её пишут в WinBox: 10M, 512k. Без буквы это просто биты в секунду. */
const UNITS = { k: 1e3, M: 1e6, G: 1e9 } as const
export const UNLIMITED = 'unlimited'

/** Биты в секунду; 0 - без ограничения, null - не скорость. */
export function parseSpeed(text: string): number | null {
  const clean = text.trim()
  if (clean === '' || clean === UNLIMITED) return 0
  const [, digits, unit] = /^(\d+)([kMG]?)$/.exec(clean) ?? []
  if (digits === undefined) return null
  return Number(digits) * (unit ? UNITS[unit as keyof typeof UNITS] : 1)
}

/** 10000000 -> 10M, 0 -> пусто: так же короче пишет и WinBox. */
export function speedText(bits: number): string {
  if (bits === 0) return ''
  const unit = (['G', 'M', 'k'] as const).find((name) => bits % UNITS[name] === 0)
  return unit ? `${bits / UNITS[unit]}${unit}` : String(bits)
}

/** Для русского текста: 10 Мбит/с. */
export function speedInWords(bits: number): string {
  if (bits >= 1e6) return `${bits / 1e6} Мбит/с`
  return bits >= 1e3 ? `${bits / 1e3} кбит/с` : `${bits} бит/с`
}
