import { useState } from 'react'
import { Send, Users, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Panel, PlainTalk, usePlayback } from '@/shared/ui'
import { useApp } from '@/store'
import { otherVlan, sendAll, sendPacket, STAND_HOSTS, type Flight, type HostKey, type Stand, type VlanId } from '../logic/vlan'
import { ALL_STEPS, allText, HOST_NAMES, stepText, VLAN_PLAIN, WINBOX_NOTES, WINBOX_RULE, type StepText } from '../texts/vlan'
import { BridgeWindows } from './BridgeWindows'
import { VlanScene, type Hot } from './VlanScene'

/** «Цветные виртуальные провода»: порт клеит наклейку, кабель везёт два цвета сразу, порт на выходе её снимает. */
export function VlanSection() {
  const { stand, from, to } = useApp((state) => state.subnets)
  const setSubnets = useApp((state) => state.setSubnets)
  const [flights, setFlights] = useState<Flight[]>([])
  const [index, setIndex] = useState(0)
  const [hot, setHot] = useState<Hot | null>(null)
  const [touched, setTouched] = useState(false)

  const [single] = flights
  const texts: StepText[] = !single ? [] : flights.length > 1 ? Array.from({ length: ALL_STEPS }, (_, step) => allText(flights, step)) : single.steps.map((_, step) => stepText(single, step))
  const playback = usePlayback({ length: texts.length, index, onChange: setIndex, stepMs: 1500 })

  const send = (next: Flight[]) => {
    setFlights(next)
    setIndex(0)
    playback.play()
  }
  // Поменялись настройки - прежний полёт уже неправда, убираем его со схемы.
  const change = (patch: { stand?: Stand; from?: HostKey; to?: HostKey }) => {
    playback.pause()
    setFlights([])
    setIndex(0)
    setSubnets(patch)
  }
  const togglePort = (id: HostKey) => {
    setTouched(true)
    change({ stand: { ...stand, access: { ...stand.access, [id]: otherVlan(stand.access[id]) } } })
  }
  const toggleTrunk = (vlan: VlanId) => change({ stand: { ...stand, trunk: { ...stand.trunk, [vlan]: !stand.trunk[vlan] } } })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h2 className="text-2xl leading-tight font-semibold">Один кабель, два цвета внутри</h2>
          <p className="mt-1 text-[15px] text-ink-2">Щёлкай по портам и галочкам, потом отправляй пакет.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <HostSelect label="От кого" value={from} except={to} onChange={(id) => change({ from: id })} />
          <HostSelect label="Кому" value={to} except={from} onChange={(id) => change({ to: id })} />
          <Button look="primary" onClick={() => send([sendPacket(stand, from, to)])}>
            <Send aria-hidden className="size-4" />
            Отправить пакет
          </Button>
          <Button onClick={() => send(sendAll(stand))}>
            <Users aria-hidden className="size-4" />
            Пустить всех сразу
          </Button>
        </div>
      </div>

      <VlanScene stand={stand} flights={flights} index={index} from={from} to={to} hot={hot} hint={!touched} onHot={setHot} onPort={togglePort} onTrunk={toggleTrunk} />
      <StepTrail texts={texts} index={index} stopped={flights.length === 1 && single!.outcome !== 'delivered'} onStep={playback.goTo} />

      <Panel className="px-4 pt-3 pb-4 sm:px-5">
        <div className="mb-2 flex flex-wrap items-baseline gap-x-4">
          <h3 className="text-xl font-semibold">Как это выглядит в WinBox</h3>
          <p className="text-[15px] text-ink-2">Наведи на порт на схеме — подсветится его строка. Поменяй цвет — поменяется число.</p>
        </div>
        <BridgeWindows stand={stand} hot={hot} onHot={setHot} />
        <div className="mt-4 grid gap-x-8 gap-y-3 lg:grid-cols-2">
          <dl className="space-y-1 text-[15px]">
            {WINBOX_RULE.map(({ term, text }) => (
              <div key={term}>
                <dt className="inline font-semibold">{term}</dt> — <dd className="inline">{text}</dd>
              </div>
            ))}
          </dl>
          <ul className="space-y-1 text-[15px] text-ink-2">
            {WINBOX_NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      </Panel>
      <PlainTalk>
        <p>{VLAN_PLAIN}</p>
      </PlainTalk>
    </div>
  )
}

function HostSelect({ label, value, except, onChange }: { label: string; value: HostKey; except: HostKey; onChange: (id: HostKey) => void }) {
  return (
    <label className="text-sm text-ink-2 max-sm:w-[calc(50%-0.375rem)]">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as HostKey)} className="mt-0.5 block h-10 w-full rounded-lg border border-steel bg-paper px-2 text-[15px] font-medium text-ink hover:border-ink-3 sm:w-44">
        {STAND_HOSTS.filter((host) => host.id !== except).map((host) => (
          <option key={host.id} value={host.id}>
            {HOST_NAMES[host.id]}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Жизнь пакета по шагам: сама идёт следом за полётом, по любому шагу можно щёлкнуть и рассмотреть его. */
function StepTrail({ texts, index, stopped, onStep }: { texts: StepText[]; index: number; stopped: boolean; onStep: (index: number) => void }) {
  if (texts.length === 0) return <p className="min-h-24 pt-2 text-[17px] text-ink-2">Пакет ещё не отправлен.</p>
  return (
    <div className="min-h-24">
      <ol className="flex flex-wrap gap-1.5" aria-label="Шаги пакета">
        {texts.map((step, at) => {
          const failed = stopped && at === texts.length - 1
          return (
            <li key={step.title}>
              <button
                type="button"
                onClick={() => onStep(at)}
                aria-current={at === index ? 'step' : undefined}
                className={cx(
                  'flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[15px] font-medium transition-colors duration-150',
                  at === index ? 'bg-tape text-ink' : at < index ? 'bg-ink/12 text-ink' : 'text-ink-2 hover:bg-ink/8',
                )}
              >
                {failed && <X aria-hidden strokeWidth={3} className="size-4 text-bad" />}
                {at + 1}. {step.title}
              </button>
            </li>
          )
        })}
      </ol>
      <p aria-live="polite" className="mt-2 max-w-[90ch] text-[17px]">
        {texts[index]?.text}
      </p>
    </div>
  )
}
