import { useId, useState } from 'react'
import { parseIp } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { cx } from '@/shared/cx'
import { AddressChip } from '@/shared/ui'
import { addressesWord, bitsWord, borderText, bytesOf, factsOf, type MaskFacts } from './logic'

const START = PLAN.cameraAddress
const number = new Intl.NumberFormat('ru-RU')

function told(facts: MaskFacts, prefix: number): string {
  const bits = 32 - prefix
  const count = `Устройствам осталось ${bits} ${bitsWord(bits)}: это ${number.format(facts.size)} ${addressesWord(facts.size)}, минус два служебных — ${number.format(facts.usable)}.`
  if (facts.role === 'network') return `${borderText(prefix)} Этот адрес раздать нельзя: все биты устройства — нули, это имя самой сети.`
  if (facts.role === 'broadcast') return `${borderText(prefix)} Этот адрес раздать нельзя: все биты устройства — единицы, это крик «всем сразу».`
  return `${borderText(prefix)} ${count}`
}

/** 32 бита адреса и подвижная черта между сетью и устройством. */
export default function MaskBits() {
  const id = useId()
  const [text, setText] = useState<string>(START)
  const [ip, setIp] = useState(() => parseIp(START)!)
  const [prefix, setPrefix] = useState(24)
  const wrong = parseIp(text) === null
  const facts = factsOf(ip, prefix)
  const bytes = bytesOf(ip)
  const maskParts = facts.mask.split('.')

  const type = (next: string) => {
    setText(next)
    const parsed = parseIp(next)
    if (parsed !== null) setIp(parsed)
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-[200px_minmax(0,1fr)]">
        <div>
          <label htmlFor={`${id}-ip`} className="mb-1 block font-medium">
            Адрес
          </label>
          <input
            id={`${id}-ip`}
            value={text}
            onChange={(event) => type(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={wrong}
            aria-describedby={wrong ? `${id}-error` : undefined}
            className={cx('h-10 w-full rounded-lg border bg-paper px-3 font-mono', wrong ? 'border-bad' : 'border-ink-3')}
          />
        </div>
        <div>
          <label htmlFor={`${id}-mask`} className="mb-1 block font-medium">
            Маска: <span className="font-mono">/{prefix}</span>, она же <span className="font-mono">{facts.mask}</span>
          </label>
          <input id={`${id}-mask`} type="range" min={8} max={30} value={prefix} onChange={(event) => setPrefix(Number(event.target.value))} aria-valuetext={`/${prefix}, ${facts.mask}`} className="h-10 w-full cursor-pointer accent-ink" />
        </div>
        {wrong && (
          <p id={`${id}-error`} className="text-bad sm:col-span-2">
            Нужны четыре числа от 0 до 255 через точку. Пока показан прежний адрес.
          </p>
        )}
      </div>

      <div aria-hidden className="grid grid-cols-2 gap-x-3 gap-y-4 min-[620px]:grid-cols-4">
        {bytes.map((byte, index) => (
          <div key={index} className="min-w-0 text-center font-mono">
            <p className="text-[20px] font-semibold tabular-nums">{parseInt(byte, 2)}</p>
            <div className="mt-1 grid grid-cols-8 gap-0.5">
              {[...byte].map((bit, place) => {
                const isNetwork = index * 8 + place < prefix
                return (
                  <span
                    key={place}
                    className={cx(
                      'grid h-9 place-items-center rounded-sm text-[14px] transition-colors duration-200 motion-reduce:transition-none',
                      isNetwork ? 'bg-lan text-white' : 'border border-dashed border-guest bg-guest-soft text-ink',
                    )}
                  >
                    {bit}
                  </span>
                )
              })}
            </div>
            <p className="mt-1 text-[14px] text-ink-2 tabular-nums">маска {maskParts[index]}</p>
          </div>
        ))}
      </div>

      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
        <li className="flex items-center gap-2">
          <span aria-hidden className="size-4 rounded-sm bg-lan" />
          номер сети, у соседей одинаковый: {prefix} {bitsWord(prefix)}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden className="size-4 rounded-sm border border-dashed border-guest bg-guest-soft" />
          номер устройства: {32 - prefix} {bitsWord(32 - prefix)}
        </li>
      </ul>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-line pt-3 text-[15px] min-[420px]:grid-cols-3">
        <div>
          <dt className="text-ink-2">Сеть</dt>
          <dd className="mt-0.5">
            <AddressChip ip={facts.network} mask={prefix} />
          </dd>
        </div>
        <div>
          <dt className="text-ink-2">Последний адрес</dt>
          <dd className="mt-0.5">
            <AddressChip ip={facts.broadcast} />
          </dd>
        </div>
        <div>
          <dt className="text-ink-2">Мест для устройств</dt>
          <dd className="mt-0.5 text-[20px] leading-tight font-semibold tabular-nums">{number.format(facts.usable)}</dd>
        </div>
      </dl>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told(facts, prefix)}
      </p>
    </div>
  )
}
