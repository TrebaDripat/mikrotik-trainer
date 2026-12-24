import type { ReactNode } from 'react'

/** Лицевые панели ступеней DevOps: рисунок на тёмном корпусе 200 × 40, цвета те же, что у панелей сетей. */
const EDGE = '#5d7480'
const DARK = '#131d24'
const LIT = '#8fa5b1'
const LAN = '#19a58c'
const WAN = '#8d74ea'
const OFFICE = '#4f8df0'
const GUEST = '#e8820c'
const OK = '#45c07a'
const BAD = '#ef6a62'
const SHEET = '#eef3f5'
const INK = '#17232b'

const Mono = ({ x, y, size = 11, fill = SHEET, anchor = 'start', children }: { x: number; y: number; size?: number; fill?: string; anchor?: 'start' | 'middle'; children: string }) => (
  <text x={x} y={y} fontSize={size} textAnchor={anchor} fontFamily="var(--font-mono)" fontWeight={600} fill={fill}>
    {children}
  </text>
)
const Box = ({ x, y, w, h, fill = DARK, stroke = EDGE }: { x: number; y: number; w: number; h: number; fill?: string; stroke?: string }) => <rect x={x} y={y} width={w} height={h} rx={3} fill={fill} stroke={stroke} strokeWidth={1.5} />

export const DEV_ART: Record<string, ReactNode> = {
  culture: (
    <g fill="none" stroke={LAN} strokeWidth={4} strokeLinecap="round">
      <path d="M100 20 C88 4 62 4 62 20 S88 36 100 20 S138 4 138 20 S112 36 100 20" />
      <path d="M20 20 H44 M156 20 H180" stroke={EDGE} strokeWidth={2.5} strokeDasharray="1 7" />
    </g>
  ),
  server: (
    <g>
      <Box x={12} y={5} w={176} h={30} />
      <Mono x={22} y={25} size={13} fill={OK}>
        ~$
      </Mono>
      <Mono x={44} y={25} size={13}>
        ls -la
      </Mono>
      <rect x={97} y={14} width={8} height={13} fill="#ffd21e" />
    </g>
  ),
  web: (
    <g>
      {[14, 74, 134].map((x, i) => (
        <g key={x}>
          <Box x={x} y={9} w={52} h={22} />
          <Mono x={x + 26} y={24} anchor="middle" size={11}>
            {['80', '8080', '5432'][i]!}
          </Mono>
        </g>
      ))}
      <path d="M66 20 H74 M126 20 H134" stroke={OK} strokeWidth={3} />
    </g>
  ),
  scripts: (
    <g>
      <rect x={34} y={3} width={132} height={34} rx={3} fill={SHEET} />
      <Mono x={44} y={17} size={11} fill={INK}>
        #!/bin/bash
      </Mono>
      <path d="M44 25 H112 M44 31 H92" stroke={EDGE} strokeWidth={2.5} strokeLinecap="round" />
      <circle cx={148} cy={27} r={6} fill={OK} />
    </g>
  ),
  git: (
    <g fill={DARK} strokeWidth={2.5}>
      <path d="M22 27 H178" stroke={LIT} fill="none" />
      <path d="M58 27 C70 27 70 11 84 11 H116 C130 11 130 27 142 27" stroke={GUEST} fill="none" />
      {[22, 58, 142, 178].map((x) => (
        <circle key={x} cx={x} cy={27} r={5.5} stroke={LIT} />
      ))}
      {[86, 114].map((x) => (
        <circle key={x} cx={x} cy={11} r={5.5} stroke={GUEST} />
      ))}
    </g>
  ),
  containers: (
    <g>
      {[OFFICE, LAN, GUEST].map((fill, i) => (
        <g key={fill}>
          <rect x={26 + i * 52} y={8} width={46} height={24} rx={2} fill={fill} />
          <path d={`M${35 + i * 52} 11 V29 M${44 + i * 52} 11 V29 M${53 + i * 52} 11 V29 M${62 + i * 52} 11 V29`} stroke={DARK} strokeWidth={2} opacity={0.4} />
        </g>
      ))}
    </g>
  ),
  delivery: (
    <g>
      <path d="M12 20 H188" stroke={EDGE} strokeWidth={3} />
      {[28, 70, 112, 154].map((x, i) => (
        <g key={x}>
          <circle cx={x} cy={20} r={10} fill={DARK} stroke={i < 3 ? OK : LIT} strokeWidth={2} />
          {i < 3 && <path d={`M${x - 4.5} 20 L${x - 1} 24 L${x + 5} 16`} fill="none" stroke={OK} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />}
        </g>
      ))}
    </g>
  ),
  iac: (
    <g>
      <rect x={18} y={5} width={62} height={30} rx={3} fill={SHEET} />
      <Mono x={25} y={17} size={10} fill="#12733b">
        + server
      </Mono>
      <Mono x={25} y={30} size={10} fill="#12733b">
        + db
      </Mono>
      <path d="M90 20 H112 M106 14 L113 20 L106 26" fill="none" stroke={LIT} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <Box x={124} y={7} w={26} h={26} stroke={OK} />
      <Box x={156} y={7} w={26} h={26} stroke={OK} />
    </g>
  ),
  cloud: (
    <g fill="none" stroke={LIT} strokeWidth={2}>
      <path d="M68 32 H132 C146 32 148 15 134 14 C132 2 112 1 106 10 C98 3 84 8 84 17 C68 16 62 31 72 32" fill={DARK} />
      <Box x={90} y={18} w={9} h={9} stroke={WAN} />
      <Box x={104} y={18} w={9} h={9} stroke={LAN} />
      <path d="M20 26 H54 M146 26 H180" stroke={EDGE} strokeDasharray="1 6" strokeLinecap="round" />
    </g>
  ),
  kube: (
    <g>
      {[12, 74, 136].map((x, i) => (
        <g key={x}>
          <Box x={x} y={5} w={52} h={30} stroke={i === 1 ? BAD : EDGE} />
          {[0, 1, 2].map((n) => (
            <circle key={n} cx={x + 13 + n * 13} cy={20} r={4.5} fill={i === 1 ? '#3a4a54' : n < 2 || i === 2 ? OK : '#3a4a54'} />
          ))}
        </g>
      ))}
    </g>
  ),
  watch: (
    <g>
      <Box x={12} y={5} w={176} h={30} />
      <path d="M20 26 L44 24 L62 27 L82 22 L98 24 L112 11 L124 9 L138 23 L156 25 L180 22" fill="none" stroke={OK} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
      <path d="M20 15 H180" stroke={BAD} strokeWidth={1.5} strokeDasharray="4 4" />
    </g>
  ),
  career: (
    <g>
      <rect x={52} y={4} width={96} height={32} rx={4} fill={SHEET} />
      <rect x={90} y={0} width={20} height={7} rx={2} fill={EDGE} />
      <path d="M72 20 C68 14 59 14 59 20 S68 26 72 20 S85 14 85 20 S76 26 72 20" fill="none" stroke={INK} strokeWidth={2.5} />
      <path d="M96 15 H138 M96 21 H130" stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
      <path d="M96 28 L100 31 L107 25" fill="none" stroke="#12733b" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
}
