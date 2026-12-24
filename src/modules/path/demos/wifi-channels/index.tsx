import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { cx } from '@/shared/cx'
import { Segmented } from '@/shared/ui'
import { air24, air5, band24, CELLS_5, cells5, centre24, isDfs, NEIGHBOURS_24, NEIGHBOURS_5, type Band, type Result, type Width } from './logic'

const CHANNELS = Array.from({ length: 13 }, (_, index) => index + 1)
/** Края картинки, МГц. */
const LOW = 2398
const HIGH = 2486
const at = (mhz: number) => ((mhz - LOW) / (HIGH - LOW)) * 100

/** Горб в клетке 100 на 100: чем громче сосед, тем выше. */
function hump({ low, high }: Band, height: number): string {
  const [left, right, top] = [at(low), at(high), 100 - height]
  const slope = 2.4
  return `M ${left} 100 C ${left + slope} 100 ${left + slope * 0.6} ${top} ${left + slope * 2} ${top} L ${right - slope * 2} ${top} C ${right - slope * 0.6} ${top} ${right - slope} 100 ${right} 100 Z`
}

const word = (left: number) => (left >= 80 ? 'просторно' : left >= 55 ? 'терпимо' : left >= 30 ? 'тесно' : 'почти ничего')

function told({ hits }: Result, wide: string): string {
  if (hits.length === 0) return `Рядом никого.${wide}`
  const names = (how: 'same' | 'partly') => hits.filter((hit) => hit.how === how).map((hit) => hit.neighbour.name.toLowerCase())
  const same = names('same')
  const partly = names('partly')
  return [
    same.length > 0 && `На одном канале с тобой: ${same.join(', ')}. Вы слышите друг друга и говорите по очереди.`,
    partly.length > 0 && `Налезает краем: ${partly.join(', ')}. Слов не разобрать, только шум: посылки бьются и летят заново.`,
  ]
    .filter(Boolean)
    .join(' ')
    .concat(wide)
}

function Air({ result, wide = '' }: { result: Result; wide?: string }) {
  const good = result.left >= 55
  return (
    <div className="grid items-start gap-x-6 gap-y-2 sm:grid-cols-[180px_1fr]">
      <div>
        <p className="text-[15px]">
          Эфира осталось: <b className={cx('font-semibold tabular-nums', good ? 'text-ok' : 'text-bad')}>{result.left}%</b>
        </p>
        <div aria-hidden className="mt-1 h-2.5 overflow-hidden rounded-full bg-ink/10">
          <div className={cx('h-full origin-left rounded-full transition-transform duration-300 motion-reduce:transition-none', good ? 'bg-ok' : 'bg-bad')} style={{ transform: `scaleX(${result.left / 100})` }} />
        </div>
        <p className="mt-1 text-[15px] font-medium">{word(result.left)}</p>
      </div>
      <p role="status" className="min-h-[4.6em] max-w-[62ch] text-[16px]">
        {told(result, wide)}
      </p>
    </div>
  )
}

function Band24() {
  const still = useReducedMotion()
  const [channel, setChannel] = useState(3)
  const [width, setWidth] = useState<'20' | '40'>('20')
  const size = Number(width) as Width
  const mine = band24(channel, size)
  const path = hump(mine, 88)
  return (
    <div className="space-y-4">
      <div>
        <div className="relative h-40 border-b border-ink">
          <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
            {NEIGHBOURS_24.map((neighbour) => (
              <path key={neighbour.name} d={hump(band24(neighbour.channel, neighbour.width), 25 + neighbour.busy)} className="fill-steel/50 stroke-ink-3" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            ))}
            <motion.path initial={false} animate={{ d: path }} transition={{ duration: still ? 0 : 0.3 }} className="fill-lan/25 stroke-lan" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
          </svg>
          {NEIGHBOURS_24.map((neighbour) => (
            <span key={neighbour.name} className="absolute bottom-1 w-[21%] -translate-x-1/2 text-center text-[13px] leading-tight" style={{ left: `${at(centre24(neighbour.channel))}%` }}>
              {neighbour.name}
            </span>
          ))}
          <span className="absolute top-0 -translate-x-1/2 rounded bg-lan px-1.5 text-[13px] font-semibold whitespace-nowrap text-white" style={{ left: `${at((mine.low + mine.high) / 2)}%` }}>
            Твоя точка
          </span>
        </div>
        <div aria-hidden className="relative h-6 text-[13px]">
          {CHANNELS.map((item) => (
            <span key={item} className={cx('absolute top-0.5 -translate-x-1/2 tabular-nums', item === channel ? 'font-bold text-lan' : 'text-ink-2')} style={{ left: `${at(centre24(item))}%` }}>
              {item}
            </span>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 text-[15px]">
        <label className="min-w-56 flex-1 basis-56">
          <span className="mb-1 block font-medium">
            Канал {channel}, в WinBox это {centre24(channel)} МГц
          </span>
          <input type="range" min={1} max={13} value={channel} onChange={(event) => setChannel(Number(event.target.value))} className="h-9 w-full accent-lan" />
        </label>
        <Segmented label="Ширина канала" options={[{ value: '20', label: '20 МГц' }, { value: '40', label: '40 МГц' }]} value={width} onChange={setWidth} />
      </div>
      <Air result={air24(channel, size)} wide={size === 40 ? ' Широкая полоса обещает двойную скорость, но здесь она занимает почти половину диапазона.' : ''} />
    </div>
  )
}

function Band5() {
  const [channel, setChannel] = useState<number>(36)
  const [width, setWidth] = useState<'20' | '40' | '80'>('80')
  const size = Number(width) as Width
  const mine = cells5(channel, size)
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Канал 5 ГГц" className="grid grid-cols-4 gap-1.5 min-[560px]:grid-cols-8">
        {CELLS_5.map((cell) => {
          const own = mine.includes(cell)
          const neighbour = NEIGHBOURS_5.find((item) => cells5(item.channel, item.width).includes(cell))
          return (
            <button
              key={cell}
              type="button"
              aria-pressed={own}
              onClick={() => setChannel(cell)}
              className={cx('flex h-19 flex-col items-center rounded-md border px-1 py-1 text-[13px] leading-tight transition-colors duration-150', own ? 'border-lan bg-lan-soft ring-1 ring-lan' : 'border-line hover:border-ink-3', neighbour && !own && 'bg-steel/30')}
            >
              <span className={cx('text-[15px] font-semibold tabular-nums', own && 'text-lan')}>{cell}</span>
              <span className="text-ink-2">{isDfs(cell) ? 'DFS' : ''}</span>
              <span className="mt-auto">{neighbour ? neighbour.name : own ? 'твоя' : ''}</span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
        <Segmented label="Ширина канала" options={[{ value: '20', label: '20 МГц' }, { value: '40', label: '40 МГц' }, { value: '80', label: '80 МГц' }]} value={width} onChange={setWidth} />
        <span className="text-ink-2">Щёлкни клетку, чтобы переехать</span>
      </div>
      <Air
        result={air5(channel, size)}
        wide={mine.some(isDfs) ? ' Здесь DFS: перед включением точка молча слушает эфир, нет ли радара, и телефон увидит её не сразу.' : ' DFS здесь нет: точка включается сразу.'}
      />
    </div>
  )
}

/** Кому сколько эфира: тесные 2,4 ГГц и просторные 5 ГГц. */
export default function WifiChannels() {
  const [band, setBand] = useState<'24' | '5'>('24')
  return (
    <div className="space-y-4">
      <Segmented label="Диапазон" options={[{ value: '24', label: '2,4 ГГц' }, { value: '5', label: '5 ГГц' }]} value={band} onChange={setBand} />
      {band === '24' ? <Band24 /> : <Band5 />}
      <p className="text-[13px] text-ink-2">Проценты прикинуты по простой модели, чтобы сравнивать места между собой. В живом эфире числа другие и всё время меняются.</p>
    </div>
  )
}
