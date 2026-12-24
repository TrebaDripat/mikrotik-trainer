import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Cctv, Eraser, Mail, Monitor, Printer, Send, Tv, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Segmented } from '@/shared/ui'
import { deliver, hostById, HOSTS, type Delivery, type Goal, type HostId } from './logic'

const ICON: Record<HostId, LucideIcon> = { pc: Monitor, printer: Printer, camera: Cctv, tv: Tv }
/** Сколько посылка идёт по одному кабелю, секунды. */
const FLY = 0.55

interface Shot extends Delivery {
  id: number
  from: HostId
  to: Goal
}

function told({ from, to, reason, learned }: Shot): string {
  const sender = `${learned ? `Свитч записал: ${hostById(from).name.toLowerCase()} за портом ${hostById(from).port}. ` : ''}`
  if (reason === 'broadcast') return `${sender}Кадр адресован всем, поэтому ушёл во все порты, кроме своего.`
  const target = hostById(to as HostId).name.toLowerCase()
  if (reason === 'known') return `${sender}Где ${target}, он уже знает: кадр ушёл в один порт, остальных не побеспокоил.`
  return `${sender}Где ${target}, он ещё не знает и отдал кадр всем. Чужие его выбросили.`
}

/** Посылка на одном кабеле. Слой высотой с кабель: 100% - это весь путь, поэтому хватает transform. */
function Parcel({ down, delay, mine }: { down: boolean; delay: number; mine: boolean | null }) {
  const still = useReducedMotion()
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 left-1/2 w-0"
      initial={{ y: down ? '0%' : '100%', opacity: 0 }}
      animate={{ y: down ? '100%' : '0%', opacity: down ? 1 : [0, 1, 1, 0] }}
      transition={still ? { duration: 0 } : { delay, duration: FLY, ease: 'easeInOut' }}
    >
      <span className={cx('absolute -top-3.5 -left-3.5 grid size-7 place-items-center rounded-md text-white ring-2 ring-paper', mine === false ? 'bg-steel' : 'bg-ink')}>
        <Mail className="size-4" />
      </span>
    </motion.span>
  )
}

/** Свитч с четырьмя портами: ученик шлёт посылки и видит, как растёт память. */
export default function SwitchLearning() {
  const [from, setFrom] = useState<HostId>('pc')
  const [to, setTo] = useState<Goal>('printer')
  const [memory, setMemory] = useState<HostId[]>([])
  const [shot, setShot] = useState<Shot | null>(null)

  const chooseFrom = (id: HostId) => {
    setFrom(id)
    if (to === id) setTo(from)
  }
  const send = () => {
    const delivery = deliver(memory, from, to)
    setShot({ ...delivery, id: (shot?.id ?? 0) + 1, from, to })
    setMemory(delivery.memory)
  }
  const forget = () => {
    setMemory([])
    setShot(null)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 text-[15px]">
        <div>
          <p className="mb-1 font-medium">От кого</p>
          <Segmented label="От кого" options={HOSTS.map((host) => ({ value: host.id, label: host.name }))} value={from} onChange={chooseFrom} />
        </div>
        <div>
          <p className="mb-1 font-medium">Кому</p>
          <Segmented label="Кому" options={[...HOSTS.filter((host) => host.id !== from).map((host) => ({ value: host.id as Goal, label: host.name })), { value: 'all' as Goal, label: 'Всем сразу' }]} value={to} onChange={setTo} />
        </div>
        <Button look="primary" onClick={send}>
          <Send aria-hidden className="size-4" />
          Отправить
        </Button>
      </div>

      <div className="grid gap-5 min-[720px]:grid-cols-[minmax(0,1fr)_250px]">
        <div>
          <div className="grid grid-cols-4 rounded-lg bg-ink px-1 pt-2 text-center text-white">
            <p className="col-span-4 mb-1.5 text-[15px] font-semibold">Свитч</p>
            {HOSTS.map((host) => (
              <span key={host.id} className={cx('mx-auto rounded-t-sm px-2 pt-1 pb-1.5 font-mono text-[13px] transition-colors duration-200', memory.includes(host.id) ? 'bg-lan' : 'bg-white/12 text-steel')}>
                {host.port}
              </span>
            ))}
          </div>
          <div className="grid h-24 grid-cols-4">
            {HOSTS.map((host) => {
              const lit = shot && (shot.from === host.id || shot.received.includes(host.id))
              return (
                <span key={host.id} className="relative">
                  <span aria-hidden className={cx('absolute inset-y-0 left-1/2 -translate-x-1/2 rounded-full transition-colors duration-200', lit ? 'w-2 bg-lan' : 'w-1 bg-steel')} />
                  {shot?.from === host.id && <Parcel key={shot.id} down={false} delay={0} mine={null} />}
                  {shot?.received.includes(host.id) && <Parcel key={shot.id} down delay={FLY + 0.15} mine={shot.to === 'all' || shot.to === host.id} />}
                </span>
              )
            })}
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            {HOSTS.map((host) => {
              const Icon = ICON[host.id]
              const got = shot?.received.includes(host.id)
              const mine = shot && (shot.to === 'all' || shot.to === host.id)
              return (
                <div key={host.id} className="min-w-0">
                  <span className={cx('mx-auto grid size-12 place-items-center rounded-lg border bg-paper', host.id === from ? 'border-2 border-ink' : 'border-line')}>
                    <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                  </span>
                  <p className="mt-1 text-[15px] font-medium">{host.name}</p>
                  <p className="font-mono text-[13px] text-ink-2 max-sm:hidden">{host.mac}</p>
                  <p className="h-6 text-[15px]">
                    {got && (
                      <motion.span key={shot?.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: FLY * 2 + 0.2, duration: 0.15 }} className={mine ? 'font-semibold text-ok' : 'text-ink-2'}>
                        {mine ? 'моё' : 'не мне'}
                      </motion.span>
                    )}
                  </p>
                </div>
              )
            })}
          </div>
        </div>

        <section aria-label="Память свитча">
          <h4 className="text-[15px] font-semibold">Память свитча</h4>
          <table className="mt-1.5 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-sm text-ink-2">
                <th scope="col" className="py-1 font-medium">MAC Address</th>
                <th scope="col" className="py-1 font-medium">On Interface</th>
              </tr>
            </thead>
            <tbody>
              {memory.map((id) => (
                <motion.tr key={id} initial={{ opacity: 0, backgroundColor: '#ffd21e' }} animate={{ opacity: 1, backgroundColor: 'rgba(255,210,30,0)' }} transition={{ duration: 0.8 }} className="border-b border-line font-mono text-[14px]">
                  <td className="py-1.5">{hostById(id).mac}</td>
                  <td className="py-1.5">{hostById(id).port}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          {memory.length === 0 && <p className="py-2 text-[15px] text-ink-2">Пусто: свитч только что включили.</p>}
          {memory.length > 0 && (
            <Button look="ghost" size="sm" className="mt-2 min-h-9 -ml-3" onClick={forget}>
              <Eraser aria-hidden className="size-4" />
              Выключить и включить свитч
            </Button>
          )}
        </section>
      </div>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {shot ? told(shot) : 'Отправь посылку принтеру, а потом ответ от принтера компьютеру. Второй раз свитч уже не будет искать наугад.'}
      </p>
    </div>
  )
}
