import { randomFrom } from '@/shared/random'
import type { Cluster, PodTemplate } from './types'

/** Имена и адреса, которые в настоящем кластере случайны. Здесь они зависят только от счётчика и поэтому повторяются от запуска к запуску. */

/** Текст в число: FNV-1a. Так же кластер подписывает шаблон пода. */
export function fnv(text: string): number {
  let hash = 2166136261
  for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), 16777619)
  return hash >>> 0
}

/** JSON с ключами по алфавиту: у одинакового содержимого одинаковый текст. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  const entries = Object.entries(value).filter(([, item]) => item !== undefined)
  return `{${entries
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
    .join(',')}}`
}
export const same = (a: unknown, b: unknown) => stable(a) === stable(b)

/** Посчитанные хеши: контроллеры спрашивают их каждую секунду, а шаблон меняется только вместе с целой копией кластера. */
const HASHES = new WeakMap<PodTemplate, string>()
/** Хеш шаблона пода: он стоит в именах ReplicaSet и подов. */
export function templateHash(template: PodTemplate): string {
  const known = HASHES.get(template)
  if (known) return known
  const hash = [...String(fnv(stable(template)))].map((digit) => '456789bcdf'[Number(digit)]).join('')
  HASHES.set(template, hash)
  return hash
}

/** Гласных и похожих на них цифр здесь нет, чтобы из имени случайно не вышло слово. */
const LETTERS = 'bcdfghjklmnpqrstvwxz2456789'

export function suffix(seed: number, length = 5): string {
  const random = randomFrom(Math.imul(seed, 2654435761))
  return Array.from({ length }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('')
}

/** api-6d5f9c7b48 -> api-6d5f9c7b48-8xk2p */
export const nextName = (c: Cluster, prefix: string) => `${prefix}-${suffix(++c.seq)}`

/** 2f6c1f0e-5d0b-4c55-9a44-1c1c7f3e8d21 */
export const uidOf = (text: string) => hexOf(text, 32).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, '$1-$2-4$3-a$4-$5')
/** Шестнадцатеричная подпись нужной длины. */
export function hexOf(text: string, length: number): string {
  const random = randomFrom(fnv(text))
  return Array.from({ length }, () => Math.floor(random() * 16).toString(16)).join('')
}

/** Свободный адрес: каждому узлу достаётся своя сеть 10.244.N.0/24. */
export function freeIp(c: Cluster, node: string, pod: string): string {
  const net = Math.max(0, c.nodes.findIndex((item) => item.name === node))
  const taken = new Set(c.pods.map((pod) => pod.ip))
  let host = 4 + (fnv(pod) % 240)
  while (taken.has(`10.244.${net}.${host}`)) host = host >= 250 ? 2 : host + 1
  return `10.244.${net}.${host}`
}

export function clusterIpOf(name: string): string {
  const hash = fnv(`service ${name}`)
  return `10.${96 + (hash % 16)}.${1 + ((hash >>> 4) % 254)}.${2 + ((hash >>> 12) % 250)}`
}
export const nodePortOf = (name: string) => 30000 + (fnv(`port ${name}`) % 2768)
