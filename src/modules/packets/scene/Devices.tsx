import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Cctv, Globe, Laptop, Smartphone, TowerControl, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { HOSTS, MAC, PLAN } from '@/shared/net/plan'
import { AddressChip } from '@/shared/ui'
import type { NodeId, Step } from '../scenarios/types'
import type { Box, Geometry } from './geometry'
import { Value } from './Value'

export const boxStyle = ({ x, y, w, h }: Box) => ({ left: x, top: y, width: w, height: h })

function Device({ box, icon: Icon, here, off, name, children }: { box: Box; icon: LucideIcon; here: boolean; off: boolean; name: string; children: ReactNode }) {
  return (
    <section
      aria-label={name}
      className={cx('absolute flex gap-2 rounded-lg bg-paper px-2.5 py-2 text-[15px] leading-6 ring-inset', here ? 'ring-2 ring-ink' : 'ring-1 ring-steel', off && 'opacity-45')}
      style={boxStyle(box)}
    >
      <Icon aria-hidden className="mt-0.5 size-6 shrink-0" strokeWidth={1.75} />
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  )
}

const Mac = ({ children }: { children: string }) => <p className="font-mono text-sm leading-5 text-ink-2">{children}</p>

/** Адрес ноутбука. Если на этом шаге он сменился, новый появляется вместе с прилетевшей посылкой. */
function LaptopAddress({ ip, before, landed }: { ip: string; before: string; landed: number }) {
  const chip = <AddressChip ip={ip} className="text-sm!" />
  if (ip === before) return chip
  return (
    <motion.span className="inline-block rounded bg-tape p-0.5" initial={{ opacity: 0, scale: 1.25 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: landed, duration: 0.25 }}>
      {chip}
    </motion.span>
  )
}

export function Devices({ geo, steps, index, actors, landed }: { geo: Geometry; steps: Step[]; index: number; actors: NodeId[]; landed: number }) {
  const step = steps[index]!
  const at = (node: NodeId) => ({ box: geo.nodes[node], here: step.path.at(-1) === node, off: !actors.includes(node) })
  const address = (of?: Step) => of?.laptop?.ip ?? PLAN.laptopAddress
  const knows = step.laptop?.knows
  const news = knows && steps[index - 1]?.laptop?.knows?.value !== knows.value
  return (
    <>
      <Device {...at('laptop')} icon={Laptop} name={HOSTS.laptop.name}>
        <p className="flex items-center gap-2 whitespace-nowrap">
          <strong className="font-semibold">{HOSTS.laptop.name}</strong>
          <LaptopAddress ip={address(step)} before={address(steps[index - 1] ?? step)} landed={landed} />
        </p>
        <Mac>{MAC.laptop}</Mac>
        {address(step) === '0.0.0.0' && <p className="text-sm leading-6">своего адреса пока нет</p>}
        {knows && (
          <motion.p
            className={cx('-ml-1 flex w-max items-baseline gap-1.5 rounded-sm px-1 text-sm leading-6', news && 'bg-tape')}
            initial={{ opacity: news ? 0 : 1 }}
            animate={{ opacity: 1 }}
            transition={{ delay: news ? landed : 0, duration: 0.25 }}
          >
            {knows.label} <Value text={knows.value} />
          </motion.p>
        )}
      </Device>

      <Device {...at('camera')} icon={Cctv} name={`${HOSTS.camera.name}, локальный сервер`}>
        <p className="flex items-center gap-2 whitespace-nowrap">
          <strong className="font-semibold">{HOSTS.camera.name}</strong>
          <AddressChip ip={PLAN.cameraAddress} className="text-sm!" />
        </p>
        <div className="flex items-baseline justify-between gap-2">
          <Mac>{MAC.camera}</Mac>
          <span className="text-sm leading-5 text-ink-2">сервер</span>
        </div>
      </Device>

      <Device {...at('provider')} icon={TowerControl} name="Провайдер">
        <p className="flex items-center justify-between gap-2 leading-5">
          <strong className="font-semibold">Провайдер</strong>
          <span className="font-mono text-sm text-ink-2">{MAC.isp}</span>
        </p>
        <p className="flex items-center justify-between gap-2 text-sm leading-6">
          шлюз <AddressChip ip={PLAN.ispGateway} className="text-sm!" />
        </p>
        <p className="flex items-center justify-between gap-2 text-sm leading-6">
          сервер имён <AddressChip ip={PLAN.ispDns} className="text-sm!" />
        </p>
      </Device>

      <Device {...at('site')} icon={Globe} name="Сайт">
        <strong className="font-semibold">Сайт</strong>
        <p className="text-sm leading-5 text-ink-2">{PLAN.siteName}</p>
        <AddressChip ip={PLAN.siteAddress} className="-ml-6 text-sm!" />
      </Device>

      <Device {...at('phone')} icon={Smartphone} name="Телефон вне дома">
        <strong className="font-semibold">Телефон</strong>
        <p className="text-sm leading-5 text-ink-2">вне дома</p>
        <AddressChip ip={PLAN.outsideAddress} className="-ml-6 text-sm!" />
      </Device>
    </>
  )
}
