import type { ReactNode } from 'react'
import type { LevelId } from '@/shared/lessons'

/**
 * Лицевые панели устройств в шкафу: у каждой ступени своё. Рисунок на тёмном корпусе 200 × 40,
 * цвета кабелей те же, что во всём приложении.
 */
const EDGE = '#5d7480'
const DARK = '#131d24'
const LIT = '#8fa5b1'
const LAN = '#19a58c'
const WAN = '#8d74ea'
const OFFICE = '#4f8df0'
const GUEST = '#e8820c'
const OK = '#45c07a'
const BAD = '#ef6a62'

const Jack = ({ x, y, fill = DARK }: { x: number; y: number; fill?: string }) => (
  <g>
    <rect x={x} y={y} width={12} height={11} rx={1.5} fill={fill} stroke={EDGE} />
    <rect x={x + 3.5} y={y + 7.5} width={5} height={3.5} fill={fill === DARK ? EDGE : DARK} opacity={fill === DARK ? 1 : 0.55} />
  </g>
)

const Plate = ({ x, w, children }: { x: number; w: number; children: string }) => (
  <g>
    <rect x={x} y={11} width={w} height={18} rx={2} fill="#eef3f5" />
    <text x={x + w / 2} y={24} textAnchor="middle" fontSize={11} fontFamily="var(--font-mono)" fontWeight={600} fill="#17232b">
      {children}
    </text>
  </g>
)

const ART: Record<LevelId, ReactNode> = {
  start: (
    <g fill={DARK} stroke={LIT} strokeWidth={1.5}>
      <path d="M36 20 H84 M116 20 H164" stroke={LAN} strokeWidth={3} />
      <rect x={14} y={11} width={24} height={15} rx={2} />
      <path d="M10 29 H42" strokeWidth={2.5} />
      <rect x={84} y={12} width={32} height={16} rx={3} />
      <path d="M92 12 V5 M108 12 V5" />
      <circle cx={175} cy={20} r={11} />
      <path d="M164 20 H186 M175 9 C169 15 169 25 175 31 C181 25 181 15 175 9" fill="none" />
    </g>
  ),
  wires: (
    <g>
      {Array.from({ length: 12 }, (_, i) => (
        <Jack key={i} x={6 + i * 16} y={14} fill={[1, 4, 5, 9].includes(i) ? LAN : DARK} />
      ))}
      {[1, 4, 5, 9].map((i) => (
        <circle key={i} cx={12 + i * 16} cy={8} r={1.8} fill={OK} />
      ))}
    </g>
  ),
  address: (
    <g>
      <Plate x={4} w={90}>192.168.88.1</Plate>
      <Plate x={102} w={36}>/24</Plate>
      <Plate x={146} w={50}>.254</Plate>
    </g>
  ),
  routes: (
    <g fill="none" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 20 H70" stroke={LIT} />
      <path d="M96 20 H104 L128 8 H176" stroke={LAN} />
      <path d="M170 3 L177 8 L170 13" stroke={LAN} />
      <path d="M104 20 L128 32 H176" stroke={EDGE} strokeDasharray="1 7" />
      <circle cx={83} cy={20} r={12} fill={DARK} stroke={LIT} strokeWidth={1.5} />
      <path d="M77 20 H89 M85 16 L89 20 L85 24" stroke={LIT} strokeWidth={1.8} />
    </g>
  ),
  services: (
    <g>
      {['80', '443', '53', '25'].map((port, i) => (
        <g key={port}>
          <rect x={6 + i * 48} y={7} width={42} height={26} rx={2.5} fill={DARK} stroke={EDGE} />
          <circle cx={13 + i * 48} cy={27} r={2} fill={i < 3 ? OK : EDGE} />
          <text x={29 + i * 48} y={23.5} textAnchor="middle" fontSize={12} fontFamily="var(--font-mono)" fontWeight={600} fill="#dfe8ec">
            {port}
          </text>
        </g>
      ))}
    </g>
  ),
  shield: (
    <g fill={DARK} stroke={EDGE}>
      {[0, 1, 2].map((row) =>
        Array.from({ length: 9 }, (_, i) => {
          const x = 4 + i * 22 - (row % 2) * 11
          return x > 78 && x < 112 ? null : <rect key={`${row} ${i}`} x={Math.max(x, 4)} y={5 + row * 10.5} width={x < 4 ? 9 : 20} height={9} rx={1} />
        }),
      )}
      <path d="M86 20 H108 M101 14 L108 20 L101 26" fill="none" stroke={OK} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  wifi: (
    <g fill="none" strokeLinecap="round">
      <rect x={78} y={24} width={44} height={10} rx={5} fill={DARK} stroke={LIT} strokeWidth={1.5} />
      <circle cx={100} cy={29} r={2} fill={OK} />
      <path d="M90 17 A14 14 0 0 1 110 17" stroke={LIT} strokeWidth={2.5} />
      <path d="M81 10 A26 26 0 0 1 119 10" stroke={LIT} strokeWidth={2.5} opacity={0.75} />
      <path d="M66 30 H20 M134 30 H180" stroke={EDGE} strokeWidth={2.5} strokeDasharray="1 7" />
    </g>
  ),
  vlan: (
    <g>
      {[OFFICE, OFFICE, OFFICE, GUEST, GUEST].map((fill, i) => (
        <Jack key={i} x={6 + i * 16} y={14} fill={fill} />
      ))}
      <rect x={96} y={9} width={98} height={22} rx={4} fill={DARK} stroke={EDGE} />
      <path d="M98 16 H192" stroke={OFFICE} strokeWidth={4} />
      <path d="M98 24 H192" stroke={GUEST} strokeWidth={4} />
    </g>
  ),
  vpn: (
    <g>
      <path d="M40 13 H160 M40 27 H160" stroke={EDGE} strokeWidth={2} strokeDasharray="4 5" />
      <path d="M40 20 H160" stroke={WAN} strokeWidth={5} />
      <rect x={10} y={8} width={30} height={24} rx={3} fill={DARK} stroke={LIT} strokeWidth={1.5} />
      <rect x={160} y={8} width={30} height={24} rx={3} fill={DARK} stroke={LIT} strokeWidth={1.5} />
      <rect x={90} y={14} width={20} height={14} rx={2.5} fill="#eef3f5" />
      <path d="M95 14 V10 A5 5 0 0 1 105 10 V14" fill="none" stroke="#eef3f5" strokeWidth={2.5} />
    </g>
  ),
  care: (
    <g>
      <rect x={8} y={9} width={78} height={22} rx={3} fill={DARK} stroke={EDGE} />
      {Array.from({ length: 6 }, (_, i) => (
        <rect key={i} x={12 + i * 12} y={13} width={9} height={14} rx={1.5} fill={i < 5 ? OK : EDGE} opacity={i < 5 ? 0.45 + i * 0.12 : 0.5} />
      ))}
      <path d="M104 28 L116 20 L126 24 L138 10 L150 18 L162 14" fill="none" stroke={LIT} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={182} cy={20} r={11} fill={DARK} stroke={LIT} strokeWidth={1.5} />
      <path d="M182 13 V20 L187 23" fill="none" stroke={LIT} strokeWidth={2} strokeLinecap="round" />
    </g>
  ),
  hunt: (
    <g>
      <rect x={6} y={7} width={188} height={26} rx={3} fill={DARK} stroke={EDGE} />
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i}>
          <circle cx={24 + i * 21.5} cy={16} r={4} fill={i === 5 ? BAD : OK} opacity={i === 5 ? 1 : 0.8} />
          <text x={24 + i * 21.5} y={29.5} textAnchor="middle" fontSize={8} fontFamily="var(--font-mono)" fill={LIT}>
            {i + 1}
          </text>
        </g>
      ))}
    </g>
  ),
  job: (
    <g>
      <rect x={52} y={4} width={96} height={32} rx={4} fill="#eef3f5" />
      <rect x={90} y={0} width={20} height={7} rx={2} fill={EDGE} />
      <circle cx={70} cy={17} r={5} fill="#17232b" />
      <path d="M61 31 A9 8 0 0 1 79 31" fill="#17232b" />
      <path d="M90 15 H136 M90 21 H128" stroke="#17232b" strokeWidth={2.5} strokeLinecap="round" />
      <path d="M90 28 L94 31 L101 25" fill="none" stroke="#12733b" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
}

export const RackArt = ({ level, className }: { level: LevelId; className?: string }) => (
  <svg aria-hidden viewBox="0 0 200 40" className={className}>
    {ART[level]}
  </svg>
)
