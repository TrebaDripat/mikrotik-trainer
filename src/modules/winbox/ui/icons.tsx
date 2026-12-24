import type { ReactNode } from 'react'
import { cx } from '@/shared/cx'
import type { WbIcon } from '../engine/types'

/*
 * Значки нарисованы заново в духе WinBox 3: мелкие, цветные, с тёмным контуром.
 * Сетка 16×16, без градиентов и id, поэтому один значок можно повторять сколько угодно раз.
 */
const BLUE = '#3b55cf'
const NAVY = '#21338f'
const GREEN = '#2f8f3e'
const RED = '#d32020'
const GOLD = '#f2c14e'
const BROWN = '#8a6512'
const GREY = '#5c656d'

const line = (d: string, stroke: string, width = 1.4) => <path d={d} fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
const waves = (stroke: string) => line('M4.9 3.2a4.6 4.6 0 0 0 0 5.6M11.1 3.2a4.6 4.6 0 0 1 0 5.6M2.6 1.4a8 8 0 0 0 0 9.2M13.4 1.4a8 8 0 0 1 0 9.2', stroke, 1.3)
const sheet = <path d="M3 1h7l3 3v11H3z" fill="#fff" stroke={GREY} />
const arch = (
  <>
    {line('M1 11.5h14', NAVY, 1.8)}
    {line('M1.8 11C2.6 6 5.4 4 8 4s5.4 2 6.2 7', BLUE, 1.5)}
    {line('M5 5.6v5.6M8 4.2v7M11 5.6v5.6', '#8a96e6', 1)}
  </>
)

const ART: Record<WbIcon, ReactNode> = {
  quickset: (
    <>
      {line('M2.4 13.6 9.6 6.4', GREY, 2.4)}
      <path d="m11.4 1 1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill={GOLD} stroke={BROWN} strokeWidth=".6" />
    </>
  ),
  capsman: (
    <>
      {waves(GREEN)}
      {line('M8 6.4V14M5 14.4h6', GREY, 1.5)}
      <circle cx="8" cy="6" r="1.8" fill={GREEN} />
    </>
  ),
  interfaces: (
    <>
      <rect x="1" y="3.5" width="14" height="7.5" rx=".6" fill={GREEN} stroke="#1c5f28" />
      <rect x="3" y="5.5" width="4" height="3.4" fill="#14401c" />
      <rect x="9.6" y="5" width="3.8" height="4.2" fill="#dfe3ea" stroke="#14401c" strokeWidth=".7" />
      {line('M3 11.8v1.6M5.2 11.8v1.6M7.4 11.8v1.6M9.6 11.8v1.6', '#c79200', 1.4)}
    </>
  ),
  wireless: (
    <>
      {waves(BLUE)}
      {line('M8 6.4V14M5 14.4h6', GREY, 1.5)}
      <circle cx="8" cy="6" r="1.8" fill={BLUE} />
    </>
  ),
  wireguard: (
    <>
      <path d="M8 1l6 2v5c0 4-3 6.2-6 7.2C5 14.2 2 12 2 8V3z" fill="#9f1d1d" stroke="#6a0f0f" />
      <circle cx="8" cy="6.4" r="1.7" fill="#fff" />
      <path d="M8 7l1.3 4H6.7z" fill="#fff" />
    </>
  ),
  bridge: arch,
  ppp: (
    <>
      <rect x=".8" y="1.8" width="7" height="5.4" fill="#bfe1ff" stroke={NAVY} />
      <rect x="8.2" y="8.2" width="7" height="5.4" fill="#bfe1ff" stroke={NAVY} />
      {line('M4 7.6v3.6h3.6', GREEN, 1.5)}
    </>
  ),
  switch: (
    <>
      {line('M3 3h9.5M10.6 1.2 12.6 3l-2 1.8', NAVY, 1.3)}
      <rect x="1" y="6.5" width="14" height="6.5" rx=".8" fill={BLUE} stroke={NAVY} />
      {line('M3.2 9.7h1.2M6.2 9.7h1.2M9.2 9.7h1.2M12.2 9.7h.8', '#fff', 1.8)}
    </>
  ),
  mesh: (
    <>
      {line('M3 3.5 8 8l5-4.5M8 8l-4.5 4.5M8 8l4.5 4.5M3 3.5l.5 9M13 3.5l-.5 9', '#8a8a8a', 1)}
      <g fill={GREEN} stroke="#1c5f28" strokeWidth=".7">
        <circle cx="3" cy="3.5" r="1.9" />
        <circle cx="13" cy="3.5" r="1.9" />
        <circle cx="3.5" cy="12.5" r="1.9" />
        <circle cx="12.5" cy="12.5" r="1.9" />
      </g>
      <circle cx="8" cy="8" r="2.2" fill={GOLD} stroke={BROWN} strokeWidth=".7" />
    </>
  ),
  ip: (
    <>
      <rect x=".7" y="2.7" width="14.6" height="10.6" rx="1.2" fill={BLUE} stroke={NAVY} />
      {line('M4.8 5.5v5M8 10.5v-5h2a1.6 1.6 0 0 1 0 3.2H8', '#fff', 1.6)}
    </>
  ),
  ipv6: (
    <>
      <rect x=".7" y="2.7" width="14.6" height="10.6" rx="1.2" fill="#1f7f72" stroke="#0f4a42" />
      {line('M3.3 6.8 5 10.5l1.7-3.7M12 5.4c-2 .3-3.2 1.7-3.2 3.3a1.8 1.8 0 1 0 1.8-1.7c-.9 0-1.5.5-1.8 1.2', '#fff', 1.4)}
    </>
  ),
  mpls: (
    <>
      <path d="M1.2 4h8.8l4.5 4-4.5 4H1.2z" fill={GOLD} stroke={BROWN} />
      {line('M3.5 6.8h5M3.5 9.2h3.5', BROWN, 1.1)}
    </>
  ),
  routing: (
    <>
      {line('M1.5 4h3.7l4.6 8h2.7', BLUE, 1.6)}
      {line('M1.5 12h3.7l4.6-8h2.7', RED, 1.6)}
      <path d="M12 1.8 15.2 4 12 6.2z" fill={RED} />
      <path d="M12 9.8l3.2 2.2-3.2 2.2z" fill={BLUE} />
    </>
  ),
  system: (
    <>
      <path d="M6.9 1h2.2l.4 1.9 1.3.6 1.7-1.1 1.5 1.5-1 1.7.5 1.3 2 .4v2.2l-2 .4-.5 1.3 1 1.7-1.5 1.5-1.7-1.1-1.3.6-.4 1.9H6.9l-.4-1.9-1.3-.6-1.7 1.1L2 12.9l1.1-1.7-.6-1.3-1.9-.4V7.3l1.9-.4.6-1.3L2 3.9l1.5-1.5 1.7 1.1 1.3-.6z" fill="#a9b2ba" stroke={GREY} strokeWidth=".9" />
      <circle cx="8" cy="8.3" r="2.3" fill="#f0f0f0" stroke={GREY} strokeWidth=".9" />
    </>
  ),
  queues: (
    <>
      <rect x="1.5" y="2" width="13" height="3" fill={GREEN} />
      <rect x="1.5" y="6.5" width="8.5" height="3" fill={GOLD} />
      <rect x="1.5" y="11" width="5" height="3" fill={RED} />
    </>
  ),
  files: <path d="M1 3h5.2l1.4 1.8H15V13H1z" fill={GOLD} stroke={BROWN} />,
  log: (
    <>
      {sheet}
      {line('M5 6.2h6M5 8.7h6M5 11.2h4', BLUE, 1.1)}
    </>
  ),
  radius: (
    <>
      <circle cx="6" cy="4.7" r="2.7" fill="#f0b88f" stroke="#8a5a35" strokeWidth=".8" />
      <path d="M1.3 14c0-3.2 2-5 4.7-5s4.7 1.8 4.7 5z" fill={BLUE} stroke={NAVY} strokeWidth=".8" />
      <circle cx="12.6" cy="6.5" r="1.7" fill="none" stroke="#c79200" strokeWidth="1.3" />
      {line('M12.6 8.3v4.2M12.6 11h1.5', '#c79200', 1.3)}
    </>
  ),
  tools: (
    <>
      {line('M3 13 9 7', '#8f979e', 2.8)}
      <path d="M8.3 5.2a3.6 3.6 0 0 1 4.9-3.3l-2 2 .9 1.2 2.5-.7a3.6 3.6 0 0 1-4.7 3.9z" fill="#8f979e" stroke={GREY} strokeWidth=".7" />
      {line('M2.6 2.6 6.2 6.2', RED, 2.6)}
      {line('M7 7l5.8 5.8', GREY, 1.4)}
    </>
  ),
  terminal: (
    <>
      <rect x="1" y="2.5" width="14" height="11" rx=".8" fill="#141414" stroke={GREY} />
      {line('M3.5 5.8 5.7 8l-2.2 2.2M7.4 10.5h3.8', '#46dc5c', 1.4)}
    </>
  ),
  dot1x: (
    <>
      {line('M4.9 7V5.2a3.1 3.1 0 0 1 6.2 0V7', GREY, 1.7)}
      <rect x="2.5" y="7" width="11" height="7.5" rx=".9" fill={GOLD} stroke={BROWN} />
      {line('M8 10v2', '#5a430a', 1.7)}
    </>
  ),
  partition: (
    <>
      <circle cx="8" cy="8" r="6.3" fill="#a9ccf3" stroke={NAVY} strokeWidth=".9" />
      <path d="M8 8V1.7A6.3 6.3 0 0 1 14.3 8z" fill="#e8820c" stroke="#8a4c05" strokeWidth=".9" />
    </>
  ),
  supout: (
    <>
      {sheet}
      {line('M8 6v6M5 9h6', RED, 2.1)}
    </>
  ),
  manual: (
    <>
      <path d="M2.5 3.2A1.7 1.7 0 0 1 4.2 1.5H13V14.5H4.2a1.7 1.7 0 0 1-1.7-1.7z" fill={BLUE} stroke={NAVY} />
      {line('M4 12.4h8.8', '#fff', 1.2)}
      {line('M6.3 5.2a1.7 1.7 0 1 1 2.5 1.5c-.6.3-.8.6-.8 1.2M8 9.8v.1', '#fff', 1.3)}
    </>
  ),
  newwinbox: (
    <>
      <circle cx="8" cy="8" r="7" fill="#2f62d9" stroke="#1b3c92" />
      {line('M3.7 5.5 6 11l2-4.6L10 11l2.3-5.5', '#fff', 1.6)}
    </>
  ),
  exit: (
    <>
      <path d="M2.5 1.5h7v13h-7z" fill="#c98a4b" stroke="#7a4c1e" />
      <circle cx="7.9" cy="8.2" r=".8" fill="#fff3bf" />
      {line('M10.8 8h3.8M12.8 5.9 14.9 8l-2.1 2.1', RED, 1.5)}
    </>
  ),
  'row-ether': (
    <>
      <rect x="1.5" y="2.5" width="13" height="11" rx=".8" fill="#e3e7ee" stroke={GREY} />
      <path d="M4 11.5V7h2V5.2h4V7h2v4.5z" fill="#39434d" />
      {line('M5.6 11V9.4M7.2 11V9.4M8.8 11V9.4M10.4 11V9.4', GOLD, 0.9)}
    </>
  ),
  'row-bridge': arch,
  'row-vlan': (
    <>
      <path d="M1.5 4h8.3l4.7 4-4.7 4H1.5z" fill="#8a96e6" stroke={NAVY} />
      <circle cx="11" cy="8" r="1.1" fill="#fff" />
      {line('M3.8 6.2 5.3 9.8l1.5-3.6', '#fff', 1.2)}
    </>
  ),
  'row-wifi': (
    <>
      {line('M1.7 6.4a9 9 0 0 1 12.6 0M4 9a5.7 5.7 0 0 1 8 0', BLUE, 1.6)}
      <circle cx="8" cy="11.9" r="1.7" fill={BLUE} />
    </>
  ),
  'row-address': (
    <>
      <rect x="1.5" y="3.5" width="13" height="9" rx=".7" fill="#ffe27a" stroke={BROWN} />
      {line('M4 6.7h8M4 9.3h5', BROWN, 1.1)}
    </>
  ),
  'row-route': (
    <>
      {line('M1.8 8h7', GREEN, 2)}
      <path d="M8.5 4 14.6 8l-6.1 4z" fill={GREEN} />
    </>
  ),
  'row-lease': (
    <>
      <rect x="1.5" y="2.5" width="9.5" height="7" fill="#bfe1ff" stroke={NAVY} />
      {line('M3.5 12.2h5.2M6.2 9.8v2.2', NAVY, 1.2)}
      <circle cx="11.7" cy="11" r="3.3" fill="#fff" stroke={GREEN} strokeWidth="1.2" />
      {line('M11.7 9.3V11l1.2.8', GREEN, 1.1)}
    </>
  ),
  'row-accept': line('M2.5 8.7 6.4 12.5 13.5 3.8', '#1f9a2b', 2.4),
  'row-drop': line('M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8', RED, 2.4),
  'row-nat': (
    <>
      {line('M1.5 8h6', BLUE, 1.8)}
      <path d="M7 4.2 11.5 8 7 11.8z" fill={BLUE} />
      {line('M13.6 3v10', '#222', 1.8)}
    </>
  ),
  'row-plain': <circle cx="8" cy="8" r="2.6" fill="#98a2ab" stroke={GREY} strokeWidth=".8" />,
}

/** Значки кнопок и стрелки полей. */
const GLYPHS = {
  add: line('M8 2.5v11M2.5 8h11', '#1f3fd0', 3),
  remove: line('M2.5 8h11', RED, 3),
  enable: line('M2.5 8.5 6.3 12.3 13.5 3.7', '#1f3fd0', 2.4),
  disable: line('M3.5 3.5l9 9M12.5 3.5l-9 9', RED, 2.4),
  comment: (
    <>
      <path d="M2 2h12v8.7L10.7 14H2z" fill="#ffe27a" stroke={BROWN} />
      <path d="M14 10.7h-3.3V14" fill="#fff3bf" stroke={BROWN} />
    </>
  ),
  filter: <path d="M2 2.5h12L9.7 8v5.7l-3.4-1.9V8z" fill="#cfd5da" stroke="#4b545b" />,
  undo: line('M6 2.8 2.6 6.2 6 9.6M3 6.2h6.3a3.7 3.7 0 0 1 0 7.4H6.5', '#2b3fc0', 1.9),
  redo: line('M10 2.8l3.4 3.4L10 9.6M13 6.2H6.7a3.7 3.7 0 0 0 0 7.4h2.8', '#2b3fc0', 1.9),
  lock: (
    <>
      {line('M5 7V5.2a3 3 0 0 1 6 0V7', GREY, 1.6)}
      <rect x="3" y="7" width="10" height="7" rx=".8" fill={GOLD} stroke={BROWN} />
    </>
  ),
  eye: (
    <>
      <path d="M1 8c1.8-3 4.2-4.5 7-4.5S13.2 5 15 8c-1.8 3-4.2 4.5-7 4.5S2.8 11 1 8z" fill="#fff" stroke="#333" />
      <circle cx="8" cy="8" r="2.2" fill="#333" />
    </>
  ),
  down: <path d="M3.5 5.5h9L8 11z" fill="currentColor" />,
  up: <path d="M3.5 10.5h9L8 5z" fill="currentColor" />,
  /** Стрелка раскрывающегося списка: у WinBox под ней черта. */
  drop: <path d="M3.5 4h9L8 9zM3.5 10.6h9v1.6h-9z" fill="currentColor" />,
  right: <path d="M5.5 3.5v9L11 8z" fill="currentColor" />,
  maximize: <path d="M3 3h10v10H3zM3 5h10" fill="none" stroke="currentColor" strokeWidth="1.4" />,
  restore: <path d="M3 6h7v7H3zM6 6V3h7v7h-3" fill="none" stroke="currentColor" strokeWidth="1.4" />,
  close: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" strokeWidth="1.7" />,
}

export type GlyphName = keyof typeof GLYPHS

const svg = (art: ReactNode, className?: string) => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" className={cx('size-4 shrink-0', className)}>
    {art}
  </svg>
)

export const Icon = ({ name, className }: { name: WbIcon; className?: string }) => svg(ART[name], className)
export const Glyph = ({ name, className }: { name: GlyphName; className?: string }) => svg(GLYPHS[name], className)
