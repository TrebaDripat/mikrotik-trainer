import type { Yaml } from './yaml'

/** Величины Kubernetes: 100m - десятая доля ядра, 256Mi - мебибайты. */
const UNITS: Record<string, number> = { '': 1, m: 0.001, k: 1e3, M: 1e6, G: 1e9, T: 1e12, Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4 }

function quantity(value: Yaml | undefined): number | null {
  if (value === undefined || value === null) return null
  const [, number, unit = ''] = /^([+-]?[\d.]+)([A-Za-z]*)$/.exec(String(value)) ?? []
  const size = UNITS[unit]
  if (number === undefined || size === undefined || Number.isNaN(Number(number))) throw new Error("quantities must match the regular expression '^([+-]?[0-9.]+)([eEinumkKMGTP]*[-+]?[0-9]*)$'")
  return Number(number) * size
}

/** Миллиядра. */
export function cpuOf(value: Yaml | undefined): number | null {
  const cores = quantity(value)
  return cores === null ? null : Math.round(cores * 1000)
}
/** МиБ. */
export function memOf(value: Yaml | undefined): number | null {
  const bytes = quantity(value)
  return bytes === null ? null : bytes / 1024 ** 2
}

export const cpuText = (milli: number) => (milli % 1000 === 0 ? String(milli / 1000) : `${milli}m`)
export const memText = (mib: number) => (mib >= 1024 && mib % 1024 === 0 ? `${mib / 1024}Gi` : Number.isInteger(mib) ? `${mib}Mi` : String(Math.round(mib * 1024 ** 2)))

/** Словарь Go в тексте ошибки: map[string]string{"app":"api"} */
export const goMap = (value: Record<string, string>) => `map[string]string{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}:${JSON.stringify(item)}`).join(', ')}}`

export const toBase64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
export function fromBase64(text: string): string {
  const clean = text.replace(/\s/g, '')
  const wrong = clean.search(/[^A-Za-z0-9+/=]/)
  if (wrong >= 0 || clean.length % 4 !== 0) throw new Error(`illegal base64 data at input byte ${wrong >= 0 ? wrong : Math.floor(clean.length / 4) * 4}`)
  return new TextDecoder().decode(Uint8Array.from(atob(clean), (char) => char.charCodeAt(0)))
}
