import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, Minus, Package, ShieldCheck, TriangleAlert, Wrench, X, type LucideIcon } from 'lucide-react'
import type { MapNodeId, ProbeResult } from '@/core/sim/types'
import { parseIp } from '@/shared/net/ip'
import { AddressChip } from '@/shared/ui'
import { cx } from '@/shared/cx'
import { QUESTS, questInfo } from '@/shared/quests'
import { useApp } from '@/store'
import { linkNet, nodeStates, nodeTrouble, probesOf, type LinkNet, type NodeState } from './health'
import { LINKS, MAP_HEIGHT, mapNode, NODES, PROBE_TITLE, stopSpot, type MapNode } from './scheme'
import { FLY_MS, usePacketRun, type Frame } from './usePacketRun'

type NodeLook = NodeState | 'checking'

const LOOK: Record<NodeLook, { word: string; tile: string; badge: string; icon: LucideIcon }> = {
  idle: { word: 'ещё не настроено', tile: 'border-line bg-sunken text-ink-3', badge: 'bg-steel text-ink', icon: Minus },
  ok: { word: 'работает', tile: 'border-ok/50 bg-ok-soft text-ok', badge: 'bg-ok text-white', icon: Check },
  broken: { word: 'сломалось', tile: 'border-bad/60 bg-bad-soft text-bad', badge: 'bg-bad text-white', icon: X },
  checking: { word: 'проверяю', tile: 'border-ink bg-paper text-ink', badge: 'bg-ink text-white', icon: Package },
}

const NET: Record<LinkNet, string> = { off: 'stroke-steel', wan: 'stroke-wan', lan: 'stroke-lan', guest: 'stroke-guest-fill' }

/** Чем кончилась проверка: пакет вернулся, его не пустили, его правильно остановили или он прошёл, куда нельзя. */
function outcomeOf({ ok, stoppedAt }: ProbeResult): { icon: LucideIcon; color: string } {
  if (ok) return stoppedAt ? { icon: ShieldCheck, color: 'bg-ok' } : { icon: Check, color: 'bg-ok' }
  return stoppedAt ? { icon: X, color: 'bg-bad' } : { icon: TriangleAlert, color: 'bg-bad' }
}

/** Адреса внутри фразы рисуем фишками, чтобы серый был серым, а белый - белым. */
function WithAddresses({ text }: { text: string }) {
  return text.split(/(\d+(?:\.\d+){3}(?::\d+|\/\d+)?)/).map((part, index) => {
    const [ip = '', port, mask] = part.match(/^([\d.]+)(?::(\d+))?(?:\/(\d+))?$/)?.slice(1) ?? []
    return parseIp(ip) === null ? part : <AddressChip key={index} ip={ip} port={port} mask={mask === undefined ? undefined : Number(mask)} className="py-0!" />
  })
}

function NodeButton({ node, look, reached, onCheck }: { node: MapNode; look: NodeLook; reached: boolean; onCheck: () => void }) {
  const { word, tile, badge, icon: Badge } = LOOK[look]
  const Icon = node.icon
  return (
    <button
      type="button"
      onClick={onCheck}
      title={`${node.label}: ${word}. Щёлкни, чтобы проверить пакетом`}
      aria-label={`${node.label}: ${word}. Проверить пакетом`}
      style={{ left: `${node.x}%`, top: node.y - 20 }}
      className="group absolute w-10 -translate-x-1/2 rounded-lg"
    >
      <span className={cx('relative grid size-10 place-items-center rounded-lg border transition-colors duration-200 group-hover:border-ink', tile, reached && 'ring-2 ring-ink/70')}>
        <Icon aria-hidden className="size-5" />
        <AnimatePresence initial={false}>
          <motion.span
            key={look}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className={cx('absolute -right-1.5 -bottom-1.5 grid size-[18px] place-items-center rounded-full ring-2 ring-paper', badge)}
          >
            <Badge aria-hidden className="size-2.5" strokeWidth={3.5} />
          </motion.span>
        </AnimatePresence>
      </span>
      <span
        className={cx(
          'absolute text-sm leading-5 font-medium whitespace-nowrap',
          look === 'idle' ? 'text-ink-2' : 'text-ink',
          node.labelSide === 'below' ? 'top-[42px] left-1/2 -translate-x-1/2' : 'top-2.5 left-[52px]',
        )}
      >
        {node.label}
      </span>
    </button>
  )
}

/** Пакет. Слой шириной со всю схему: сдвиг на 50% - это половина схемы, поэтому хватает transform. */
function PacketChip({ frame, last }: { frame: Frame | null; last: ProbeResult }) {
  const still = useReducedMotion()
  const result = frame?.result ?? last
  const hop = frame?.hop ?? result.hops.length - 1
  const path = result.hops.map((item) => item.node)
  const finished = hop === path.length - 1 && !frame?.moving
  const outcome = outcomeOf(result)
  const returned = result.ok && !result.stoppedAt
  // Вернувшийся пакет исчезает вместе с показом, остановленный остаётся лежать там, где его остановили.
  // Без анимации пакет не летает: путь загорается сам, а на обрыве появляется знак.
  const visible = returned ? frame !== null && !still : !still || finished
  const spot = hop === path.length - 1 && !returned ? stopSpot(path) : mapNode(path[hop] ?? 'router')
  const from = mapNode(path[0] ?? 'router')
  const Icon = finished ? outcome.icon : Package
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <AnimatePresence>
        {visible && (
          <motion.div
            key={result.id}
            data-packet
            className="absolute inset-x-0 top-0 h-0"
            initial={{ x: `${from.x}%`, y: from.y, opacity: 0 }}
            animate={{ x: `${spot.x}%`, y: spot.y, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: frame?.moving ? FLY_MS / 1000 : 0.2, ease: 'easeInOut' }}
          >
            <span className={cx('absolute -top-[13px] -left-[13px] grid size-[26px] place-items-center rounded-md text-white shadow-panel ring-2 ring-paper transition-colors duration-150', finished ? outcome.color : 'bg-ink')}>
              <Icon className="size-4" />
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Идёт заявка: схема показывает, где обрыв, а причину ученик ищет сам. */
const whereOnly = ({ stoppedAt, hops }: ProbeResult) => {
  const at = mapNode(stoppedAt ?? hops.at(-1)?.node ?? 'router').label.toLowerCase()
  return stoppedAt ? `Пакет остановился здесь: ${at}. Почему, ищи в окнах WinBox.` : `Пакет прошёл туда, куда не должен: ${at}. Почему, ищи в окнах WinBox.`
}

function ResultLine({ result, lead, mystery }: { result: ProbeResult; lead?: string; mystery: boolean }) {
  const { icon: Icon, color } = outcomeOf(result)
  const hidden = mystery && !result.ok
  return (
    <>
      <p className="flex gap-2">
        <span className={cx('mt-px grid size-[18px] shrink-0 place-items-center rounded-full text-white', color)}>
          <Icon aria-hidden className="size-3" strokeWidth={3} />
        </span>
        <span>
          {lead && <strong className="font-semibold">{lead} </strong>}
          <WithAddresses text={hidden ? whereOnly(result) : result.summary} />
        </span>
      </p>
      {result.fix && !hidden && (
        <p className="flex gap-2 text-ink-2">
          <Wrench aria-hidden className="mt-0.5 mr-px ml-px size-4 shrink-0" />
          <span>
            <span className="sr-only">Что сделать: </span>
            <WithAddresses text={result.fix} />
          </span>
        </p>
      )}
    </>
  )
}

/**
 * Живая мини-схема сети. Ставится в правую колонку тренажёра WinBox (ширина 300-420 px, высота около 300 px).
 * Сама следит за хранилищем: завершён квест - запускает проверочные пакеты, поменялись настройки - пересчитывает узлы.
 */
export function LiveMap({ className }: { className?: string }) {
  const config = useApp((state) => state.config)
  const version = useApp((state) => state.version)
  const past = useApp((state) => state.past)
  const seq = useApp((state) => state.lastCompleted?.seq ?? 0)
  const ticket = useApp((state) => state.activeTicket)
  const mystery = ticket !== null
  const { run, frame, start } = usePacketRun()

  // Квест, пройденный до появления схемы, заново не показываем. После сброса прогресса счёт начинается с нуля.
  const handled = useRef(seq)
  useEffect(() => {
    if (seq === handled.current) return
    handled.current = seq
    const done = useApp.getState().lastCompleted
    if (done) start(questInfo(done.id).node, questInfo(done.id).probes)
  }, [seq, start])

  // В заявке «вчера работало» - это роутер до поломки: в истории правок его нет, чтобы Undo не чинил сам.
  const history = ticket ? [ticket.before, ...past] : past
  const states = nodeStates(config, version, history)
  const lookOf = (id: MapNodeId): NodeLook => (frame && run?.node === id ? 'checking' : states[id])

  const shown = frame?.result ?? run?.results.at(-1) ?? null
  const path = shown?.hops.map((item) => item.node) ?? []
  const reached = frame ? frame.hop + 1 : path.length
  // Дорога загорается следом за пакетом и остаётся видна, пока под схемой стоит итог.
  const lit = LINKS.filter(({ to }) => path.slice(0, reached).some((node, index, part) => index > 0 && (node === to || part[index - 1] === to)))
  const here = frame && !frame.moving ? path[frame.hop] : null

  // По порядку квестов: первой называем причину, а не следствие.
  const broken = [...new Set(QUESTS.map((quest) => quest.node))].filter((id) => states[id] === 'broken')
  const brokenResult = broken[0] ? nodeTrouble(mapNode(broken[0]), config, version, history) : null
  const allGood = NODES.every((node) => states[node.id] === 'ok')

  return (
    <section aria-label="Живая схема сети" className={cx('rounded-xl border border-line bg-paper p-3', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="text-[15px] font-semibold">Схема сети</h3>
        <p className="text-[13px] text-ink-2">проверено на RouterOS {version}</p>
      </div>

      <div className="relative mt-1.5" style={{ height: MAP_HEIGHT }}>
        <svg aria-hidden className="absolute inset-0 size-full">
          {LINKS.map((link) => {
            const from = mapNode('router')
            const to = mapNode(link.to)
            const line = { x1: `${from.x}%`, y1: from.y, x2: `${to.x}%`, y2: to.y, className: cx('transition-colors duration-200', NET[linkNet(link, config, version)]), strokeLinecap: 'round' as const }
            return (
              <g key={link.to}>
                {lit.includes(link) && <motion.line {...line} data-lit strokeWidth={9} initial={{ opacity: 0 }} animate={{ opacity: 0.3 }} transition={{ duration: 0.2 }} />}
                <line {...line} strokeWidth={2.5} strokeDasharray={link.kind === 'wifi' ? '1 7' : undefined} />
              </g>
            )
          })}
        </svg>
        {NODES.map((node) => (
          <NodeButton key={node.id} node={node} look={lookOf(node.id)} reached={here === node.id} onCheck={() => start(node.id, probesOf(node, config, version))} />
        ))}
        {run && shown && <PacketChip key={run.id} frame={frame} last={shown} />}
      </div>

      <div className="mt-2 min-h-[84px] text-sm leading-5">
        {frame && (
          <>
            <p className="text-ink-2">Проверяю: {PROBE_TITLE[frame.result.id]}</p>
            <p>
              <WithAddresses text={mystery && !frame.result.ok && !frame.moving && frame.hop === frame.result.hops.length - 1 ? 'Дальше пакет не прошёл.' : (frame.result.hops[frame.moving ? frame.hop - 1 : frame.hop]?.note ?? '')} />
            </p>
          </>
        )}
        {!run && !brokenResult && <p className="text-ink-2">{allGood ? 'Вся сеть работает. Щёлкни по узлу, чтобы пустить пакет ещё раз.' : 'Щёлкни по узлу: пакет пробежит его путь и покажет, где обрыв.'}</p>}
        <div role="status" aria-live="polite" className="space-y-1">
          {!frame && run?.results.map((result) => <ResultLine key={result.id} result={result} mystery={mystery} />)}
          {!run && brokenResult && <ResultLine result={brokenResult} mystery={mystery} lead={`Сломалось: ${broken.map((id) => mapNode(id).label.toLowerCase()).join(', ')}.`} />}
        </div>
      </div>
    </section>
  )
}
