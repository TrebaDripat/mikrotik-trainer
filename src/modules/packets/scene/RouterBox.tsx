import { motion } from 'framer-motion'
import { ListChecks, PenLine, Router, Search } from 'lucide-react'
import { cx } from '@/shared/cx'
import { MAC, PLAN } from '@/shared/net/plan'
import { AddressChip, Tape } from '@/shared/ui'
import type { Step } from '../scenarios/types'
import { boxStyle } from './Devices'
import type { CableId, Geometry } from './geometry'
import { Value } from './Value'

function Port({ title, name, ip, mac, lit, right }: { title: string; name: string; ip: string; mac: string; lit: boolean; right?: boolean }) {
  return (
    <div className={cx('text-sm leading-[18px]', right && 'text-right')}>
      <p className={cx('font-medium', lit ? 'text-white' : 'text-steel')}>
        {title} <span className="font-normal">{name}</span>
      </p>
      <AddressChip ip={ip} className="my-0.5 text-sm!" />
      <p className={cx('font-mono tracking-[-0.02em]', lit ? 'text-white' : 'text-steel')}>{mac}</p>
    </div>
  )
}

/** Гнездо в стенке роутера: сюда воткнут кабель. */
const Jack = ({ x, y, tone }: { x: number; y: number; tone?: 'lan' | 'wan' }) => (
  <span aria-hidden className={cx('absolute h-7 w-4 rounded-sm border-2 border-ink', tone === 'lan' ? 'bg-lan' : tone === 'wan' ? 'bg-wan' : 'bg-steel')} style={{ left: x - 8, top: y - 14 }} />
)

const MARK = {
  written: { icon: PenLine, text: 'Роутер записал' },
  found: { icon: Search, text: 'Роутер нашёл строчку' },
  matched: { icon: ListChecks, text: 'Подошло это правило' },
}

/** Роутер в разрезе: сверху порты с адресами, посередине стол для посылки, внизу его тетрадь. */
export function RouterBox({ geo, steps, index, lit, writeAt }: { geo: Geometry; steps: Step[]; index: number; lit: CableId[]; writeAt: number }) {
  const step = steps[index]!
  const { page } = step
  const known = steps[index - 1]?.page.rows ?? []
  const mark = page.mark && MARK[page.mark]
  const rail = geo.docks.router.y
  const lan = lit.includes('laptop') || lit.includes('camera')
  const wan = lit.includes('wan')
  return (
    <>
      <section aria-label="Роутер MikroTik" className="absolute rounded-xl bg-ink shadow-[0_10px_30px_-12px_rgb(23_35_43/0.7)]" style={boxStyle(geo.nodes.router)} />
      {/* Порты ноутбука и камеры внутри соединены мостом: по нему крик попадает из порта в порт. */}
      <span aria-hidden className={cx('absolute w-1 rounded-full', lit.includes('laptop') && lit.includes('camera') ? 'bg-lan-soft' : 'bg-ink-2')} style={{ left: geo.left + 4, top: rail, height: geo.docks.camera.y - rail }} />
      <Jack x={geo.left} y={rail} tone={lit.includes('laptop') ? 'lan' : undefined} />
      <Jack x={geo.left} y={geo.docks.camera.y} tone={lit.includes('camera') ? 'lan' : undefined} />
      <Jack x={geo.right} y={rail} tone={wan ? 'wan' : undefined} />

      <div className="absolute flex flex-col justify-between" style={boxStyle(geo.header)}>
        <p className="flex items-center justify-center gap-2 text-[15px] leading-6 font-semibold text-white">
          <Router aria-hidden className="size-5" strokeWidth={1.75} />
          Роутер MikroTik
        </p>
        <div className="flex justify-between">
          <Port title="внутри" name={PLAN.bridgeName} ip={PLAN.lanGateway} mac={MAC.routerLan} lit={lan} />
          <Port title="снаружи" name={PLAN.wanName} ip={PLAN.wanAddress} mac={MAC.routerWan} lit={wan} right />
        </div>
      </div>

      <div className="absolute grid place-items-center rounded-lg border border-dashed border-ink-3 bg-[#22323c] px-12 text-center text-sm text-steel" style={boxStyle(geo.desk)}>
        {step.path.at(-1) !== 'router' && 'Стол роутера: здесь он читает наклейки'}
      </div>

      <div className="absolute overflow-hidden rounded-md bg-paper bg-[repeating-linear-gradient(transparent_0_30px,var(--color-line)_30px_31px)] text-ink" style={boxStyle(geo.page)}>
        <p className="flex h-[31px] items-center justify-between gap-2 border-b border-steel bg-sunken px-2.5 text-[15px]">
          <strong className="truncate font-semibold">{page.title}</strong>
          <span className="shrink-0 text-sm text-ink-2">{page.tab}</span>
        </p>
        {page.rows.length === 0 && <p className="px-2.5 text-[15px] leading-[31px] text-ink-2">Пока пусто</p>}
        <dl>
          {page.rows.map((row) => {
            const fresh = !known.some((old) => old.label === row.label && old.value === row.value)
            return (
              <motion.div
                key={row.label}
                className={cx('mb-px flex h-[30px] items-center gap-2 px-2.5 text-sm', page.mark && (page.mark !== 'written' || fresh) && 'bg-tape-soft')}
                initial={{ opacity: fresh ? 0 : 1, x: fresh ? -14 : 0 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: fresh ? writeAt : 0, duration: 0.25 }}
              >
                <dt className="min-w-21 shrink-0 whitespace-nowrap text-ink-2">{row.label}</dt>
                <dd className="whitespace-nowrap">
                  <Value text={row.value} />
                </dd>
              </motion.div>
            )
          })}
        </dl>
        {mark && (
          <motion.div className="flex h-[31px] items-center px-2.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: writeAt, duration: 0.25 }}>
            <Tape>
              <mark.icon aria-hidden className="size-4" />
              {mark.text}
            </Tape>
          </motion.div>
        )}
      </div>
    </>
  )
}
