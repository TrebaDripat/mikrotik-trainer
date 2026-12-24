import { Rich } from '@/shared/ui'
import { PAIRS } from '../data/pairs'
import type { Pair } from '../data/types'
import { patchNotes, useNotes } from '../store'
import { LessonLink, Part } from './bits'
import { Finder } from './Finder'

/** «Образ и контейнер»: второе слово со строчной, если оно русское; CMD и StatefulSet пишутся как есть. */
const titleOf = ({ sides: [a, b] }: Pair) => `${a.name} и ${/^[А-Я]/.test(b.name) ? b.name[0]!.toLowerCase() + b.name.slice(1) : b.name}`

function Detail({ pair }: { pair: Pair }) {
  return (
    <article>
      <h2 className="text-[15px] font-semibold text-ink-2">{titleOf(pair)}</h2>
      <p className="mt-1 max-w-[44ch] text-[21px] leading-snug font-semibold text-balance">
        <Rich text={pair.gist} />
      </p>
      <div className="mt-5 grid border-y border-line min-[560px]:grid-cols-2 min-[560px]:divide-x min-[560px]:divide-line max-[559px]:divide-y max-[559px]:divide-line">
        {pair.sides.map((side, index) => (
          <section key={side.name} className={index === 0 ? 'py-3.5 min-[560px]:pr-5' : 'py-3.5 min-[560px]:pl-5'}>
            <h3 className="text-[17px] font-semibold">{side.name}</h3>
            <p className="mt-1 text-[16px] leading-relaxed">
              <Rich text={side.text} />
            </p>
            <p className="mt-3 text-[15px] font-semibold text-ink-2">Когда</p>
            <p className="text-[16px] leading-relaxed">
              <Rich text={side.when} />
            </p>
          </section>
        ))}
      </div>
      <Part title="На чём путаются">
        <Rich text={pair.trap} />
      </Part>
      <div className="mt-3">
        <LessonLink id={pair.lesson} />
      </div>
    </article>
  )
}

/** «Похожее и разное»: пары слов, которые путают чаще всего. */
export function PairsSection() {
  const pairId = useNotes((s) => s.pairId)
  return (
    <Finder
      label="Пары"
      groups={[{ items: PAIRS }]}
      openId={pairId}
      onOpen={(id) => patchNotes({ pairId: id })}
      row={(pair) => <span className="text-[15px] leading-snug font-medium">{titleOf(pair)}</span>}
      detail={(pair) => <Detail pair={pair} />}
      columns="min-[820px]:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]"
    />
  )
}
