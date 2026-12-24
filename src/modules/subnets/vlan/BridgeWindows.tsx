import { useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { cx } from '@/shared/cx'
import { portRows, vlanRows, type Side, type Stand } from '../logic/vlan'
import type { Hot } from './VlanScene'

/** Те же настройки, что на схеме, но такими их увидишь в WinBox: окно Bridge, вкладки Ports и VLANs. */
export function BridgeWindows({ stand, hot, onHot }: { stand: Stand; hot: Hot | null; onHot: (hot: Hot | null) => void }) {
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-2">
      {(['left', 'right'] as const).map((side) => (
        <div key={side}>
          <h4 className="text-[15px] font-semibold">{side === 'left' ? 'Свитч 1' : 'Свитч 2'}</h4>
          <div className="mt-1.5 grid grid-cols-1 items-start gap-3 sm:grid-cols-[2fr_3fr]">
            <PortsWindow side={side} stand={stand} hot={hot} onHot={onHot} />
            <VlansWindow side={side} stand={stand} hot={hot} onHot={onHot} />
          </div>
        </div>
      ))}
    </div>
  )
}

interface WindowProps {
  side: Side
  stand: Stand
  hot: Hot | null
  onHot: (hot: Hot | null) => void
}

const lit = (hot: Hot | null, side: Side, ports: string[]) => hot?.side === side && hot.ports.some((port) => ports.includes(port))

function PortsWindow({ side, stand, hot, onHot }: WindowProps) {
  return (
    <WbWindow tab="Ports" columns={['Interface', 'PVID']}>
      {portRows(stand, side).map((row) => (
        <WbRow key={row.iface} lit={lit(hot, side, [row.iface])} onEnter={() => onHot({ side, ports: [row.iface] })} onLeave={() => onHot(null)}>
          <td className="px-2 py-1">{row.iface}</td>
          <td className="px-2 py-1">
            <Fresh text={String(row.pvid)} />
          </td>
        </WbRow>
      ))}
    </WbWindow>
  )
}

function VlansWindow({ side, stand, hot, onHot }: WindowProps) {
  return (
    <WbWindow tab="VLANs" columns={['VLAN IDs', 'Tagged', 'Untagged']}>
      {vlanRows(stand, side).map((row) => {
        const ports = [...row.tagged, ...row.untagged]
        return (
          <WbRow key={row.vlan} lit={lit(hot, side, ports)} onEnter={() => onHot({ side, ports })} onLeave={() => onHot(null)}>
            <td className="px-2 py-1">{row.vlan}</td>
            <td className="px-2 py-1">
              <Fresh text={row.tagged.join(', ')} />
            </td>
            <td className="px-2 py-1">
              <Fresh text={row.untagged.join(', ')} />
            </td>
          </WbRow>
        )
      })}
    </WbWindow>
  )
}

const TABS = ['Bridge', 'Ports', 'VLANs']

function WbWindow({ tab, columns, children }: { tab: string; columns: string[]; children: ReactNode }) {
  return (
    <div className="border border-black bg-wb-face font-wb text-[13px] text-black">
      <p className="bg-wb-title px-2 py-0.5 text-white">Bridge</p>
      <div aria-hidden className="flex items-end gap-0.5 px-1 pt-1">
        {TABS.map((name) => (
          <span key={name} className={cx('border border-b-0 border-[#9a9a9a] px-2', name === tab ? 'bg-wb-face pt-1 pb-0.5 font-bold' : 'bg-wb-tab-off py-0.5 text-ink-2')}>
            {name}
          </span>
        ))}
      </div>
      <div className="min-h-32 border-t border-[#9a9a9a] bg-white">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Bridge, вкладка {tab}</caption>
          <thead>
            <tr className="border-b border-[#9a9a9a] bg-wb-face">
              {columns.map((column) => (
                <th key={column} scope="col" className="border-r border-[#c0c0c0] px-2 py-0.5 font-normal last:border-r-0">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  )
}

function WbRow({ lit: selected, onEnter, onLeave, children }: { lit: boolean; onEnter: () => void; onLeave: () => void; children: ReactNode }) {
  return (
    <tr onPointerEnter={onEnter} onPointerLeave={onLeave} className={cx('border-b border-dotted border-[#b0b0b0]', selected && 'bg-wb-select')}>
      {children}
    </tr>
  )
}

/** Значение ячейки; только что изменившееся на пару секунд помечено лентой. */
function Fresh({ text }: { text: string }) {
  const [seen, setSeen] = useState({ text, changes: 0 })
  if (seen.text !== text) setSeen({ text, changes: seen.changes + 1 })
  return (
    <motion.span
      key={seen.changes}
      className="inline-block min-h-5 rounded-[2px] px-0.5"
      initial={seen.changes === 0 ? false : { backgroundColor: 'rgb(255 210 30)' }}
      animate={{ backgroundColor: 'rgb(255 210 30 / 0)' }}
      transition={{ delay: 0.8, duration: 1.2 }}
    >
      {text}
    </motion.span>
  )
}
