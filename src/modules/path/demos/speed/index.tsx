import { useId, useState } from 'react'
import { Button } from '@/shared/ui'
import { downloadTime, duration, sizeText, speedText, type Download } from './logic'

const STEPS = {
  tariff: [10, 25, 50, 100, 200, 300, 500, 1000],
  size: [0.1, 1, 10, 100, 1000, 5000],
  files: [1, 10, 100, 1000],
  delay: [1, 5, 20, 50, 100, 200, 300],
} as const satisfies Record<keyof Download, readonly number[]>

const START: Download = { tariff: 100, size: 100, files: 1, delay: 50 }

function Slider({ label, steps, value, text, onChange }: { label: string; steps: readonly number[]; value: number; text: string; onChange: (value: number) => void }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="flex justify-between gap-3 text-[15px]">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums">{text}</span>
      </label>
      <input id={id} type="range" min={0} max={steps.length - 1} value={steps.indexOf(value)} aria-valuetext={text} onChange={(event) => onChange(steps[Number(event.target.value)]!)} className="mt-1 h-7 w-full cursor-pointer accent-ink" />
    </div>
  )
}

function told({ files, tariff }: Download, data: number, wait: number): string {
  if (wait > data) return `Дольше всего здесь ожидание: ${files === 1 ? 'файл крошечный' : 'каждый файл просят отдельно'}, и канал почти всё время пустует. Тариф побыстрее тут не поможет, поможет меньшая задержка или один архив.`
  if (wait > data * 0.2) return 'Ожидание уже заметно: пока запрос едет туда и обратно, канал простаивает. Чем мельче файлы, тем таких пауз больше.'
  return `Почти всё время едут сами данные, поэтому решает тариф. Программа покажет около ${speedText(tariff)} МБ/с, и это те же ${tariff} Мбит/с.`
}

/** Ползунки: тариф, файлы, задержка. Полоска показывает, на что ушло время. */
export default function Speed() {
  const [now, setNow] = useState(START)
  const { data, wait } = downloadTime(now)
  const total = data + wait
  const part = (data / total) * 100
  const set = (key: keyof Download) => (value: number) => setNow({ ...now, [key]: value })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="min-h-9" onClick={() => setNow({ ...now, size: 100, files: 1 })}>
          Один файл 100 МБ
        </Button>
        <Button size="sm" className="min-h-9" onClick={() => setNow({ ...now, size: 0.1, files: 1000 })}>
          Тысяча по 0,1 МБ
        </Button>
      </div>
      <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
        <Slider label="Тариф" steps={STEPS.tariff} value={now.tariff} text={`${now.tariff} Мбит/с`} onChange={set('tariff')} />
        <Slider label="Задержка" steps={STEPS.delay} value={now.delay} text={`${now.delay} мс`} onChange={set('delay')} />
        <Slider label="Размер файла" steps={STEPS.size} value={now.size} text={sizeText(now.size)} onChange={set('size')} />
        <Slider label="Сколько файлов" steps={STEPS.files} value={now.files} text={String(now.files)} onChange={set('files')} />
      </div>

      <dl className="flex flex-wrap gap-x-10 gap-y-3 border-t border-line pt-3">
        <div>
          <dt className="text-[15px] text-ink-2">Провайдер пишет</dt>
          <dd className="text-2xl font-semibold tabular-nums">{now.tariff} Мбит/с</dd>
        </div>
        <div>
          <dt className="text-[15px] text-ink-2">Программа покажет до</dt>
          <dd className="text-2xl font-semibold tabular-nums">{speedText(now.tariff)} МБ/с</dd>
        </div>
        <div>
          <dt className="text-[15px] text-ink-2">Скачать {sizeText(now.size * now.files)}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{duration(total)}</dd>
        </div>
      </dl>

      <div>
        <div aria-hidden className="flex h-7 overflow-hidden rounded-md bg-steel ring-1 ring-ink/30">
          <span className="block bg-ink transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${part}%` }} />
        </div>
        <p className="mt-1.5 flex flex-wrap justify-between gap-x-6 text-[15px]">
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-sm bg-ink" />
            Едут данные: {duration(data)}
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-sm bg-steel ring-1 ring-ink/30" />
            Ждём ответов: {duration(wait)}
          </span>
        </p>
      </div>
      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told(now, data, wait)}
      </p>
      <p className="max-w-[68ch] text-[15px] text-ink-2">Расчёт упрощён: файлы идут по одному, на каждый уходит два обмена «запрос — ответ». В жизни программы качают по несколько сразу, а часть скорости съедают служебные данные.</p>
    </div>
  )
}
