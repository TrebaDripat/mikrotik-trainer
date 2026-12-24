import { motion } from 'framer-motion'
import { BellRing, PhoneCall } from 'lucide-react'
import { cx } from '@/shared/cx'
import { workInfo } from '@/shared/devops/works'
import { Button } from '@/shared/ui'
import { clockAt, type Shift } from '../engine'
import { tied } from '../scale'
import { setShift } from '../shift'
import type { Incident } from '../types'
import { QUIET, useArrival, Words } from './Words'

/** Телефон звонит: время, кто пишет и что говорит. Часы смены пойдут, когда трубку возьмут. */
export function Call({ incident, shift }: { incident: Incident; shift: Shift }) {
  const work = workInfo(incident.id)
  const title = useArrival()
  return (
    <div className="mx-auto grid max-w-[900px] items-center gap-x-12 gap-y-6 px-4 py-6 min-[700px]:grid-cols-[272px_minmax(0,1fr)] min-[700px]:py-14">
      <motion.section
        aria-label="Телефон"
        className="mx-auto w-[272px] rounded-[2.25rem] bg-ink px-5 pt-9 pb-5 text-white shadow-panel min-[700px]:min-h-[440px]"
        animate={{ rotate: [0, -2.5, 2.5, -2.5, 2.5, 0] }}
        transition={{ duration: 0.5, repeat: 2, repeatDelay: 0.7 }}
      >
        <p className="text-center text-[60px] leading-none font-semibold">{clockAt(incident, incident.alertAt)}</p>
        <p className="mt-2 flex items-center justify-center gap-2 text-[15px] text-steel">
          <BellRing aria-hidden className="size-4" />
          Телефон звонит
        </p>
        {work.kind === 'fix' && (
          <div className="mt-8 rounded-2xl bg-white/14 px-4 py-3.5">
            <p className="text-[14px] text-steel">{work.from}</p>
            <p className="mt-0.5 text-[16px] leading-snug">{tied(work.text)}</p>
          </div>
        )}
      </motion.section>
      <div className="space-y-4">
        <h2 ref={title} tabIndex={-1} className={cx('text-2xl leading-tight font-semibold', QUIET)}>
          {work.title}
        </h2>
        <p className="text-[17px] leading-relaxed">
          <Words text={incident.intro} />
        </p>
        <p className="text-[15px] text-ink-2">Сегодня дежуришь ты. Часы идут, только пока ждёшь или что-то делаешь, а смотреть графики и журналы можно сколько угодно.</p>
        <div className="flex flex-wrap gap-2">
          <Button look="primary" onClick={() => setShift({ ...shift, taken: true })}>
            <PhoneCall aria-hidden className="size-4.5" />
            Взять трубку
          </Button>
          <Button look="ghost" className="px-3!" onClick={() => setShift(null)}>
            Не сейчас
          </Button>
        </div>
      </div>
    </div>
  )
}
