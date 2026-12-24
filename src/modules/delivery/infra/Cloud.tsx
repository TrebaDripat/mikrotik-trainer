import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Database, DoorOpen, FolderArchive, Globe, Lock, Server, Users, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import type { Action, Change } from './plan'
import type { Thing } from './resources'

interface CloudProps {
  cloud: Thing[]
  /** Что собирается сделать план. Плана нет или он устарел - пусто. */
  changes: Change[]
  orders: number
}

const MARK: Record<Action, { sign: string; word: string; look: string }> = {
  create: { sign: '+', word: 'создадут', look: 'bg-ok text-white' },
  update: { sign: '~', word: 'поменяют', look: 'bg-ink text-white' },
  delete: { sign: '−', word: 'удалят', look: 'bg-bad text-white' },
  replace: { sign: '−/+', word: 'удалят и создадут заново', look: 'bg-bad text-white' },
}

/** Знак плана в углу: то же самое, что в тексте слева от ресурса. */
const Mark = ({ action }: { action: Action | undefined }) =>
  action ? (
    <span title={MARK[action].word} className={cx('absolute -top-2.5 -right-1.5 z-10 rounded px-1.5 font-mono text-[13px] leading-5 font-bold', MARK[action].look)}>
      {MARK[action].sign}
      <span className="sr-only"> {MARK[action].word}</span>
    </span>
  ) : null

const text = (value: string | undefined) => value?.replaceAll('"', '')
/** Память сервера квадратиками: размер видно, не читая. */
const MEMORY: Record<string, number> = { 't3.micro': 1, 't3.small': 2, 't3.medium': 4 }

/** Облако: сплошное уже стоит, пунктир - только в плане. */
export function Cloud({ cloud, changes, orders }: CloudProps) {
  const at = (address: string) => {
    const thing = cloud.find((item) => item.address === address)
    const change = changes.find((item) => item.address === address)
    return { thing, ghost: !thing, action: change?.action, attrs: (thing ?? change?.want)?.attrs }
  }
  const net = at('aws_vpc.main')
  const door = at('aws_vpc_security_group_ingress_rule.web')
  const db = at('aws_db_instance.shop')
  const bucket = at('aws_s3_bucket.media')
  const servers = [...new Set([...cloud, ...changes].filter((item) => item.type === 'aws_instance').map((item) => item.address))].sort().map((address) => ({ address, ...at(address) }))
  const change = changes.find((item) => item.address === 'aws_db_instance.shop')
  const moveTo = change?.action === 'replace' && change.fields.includes('availability_zone') ? text(change.want?.attrs.availability_zone) : undefined
  const empty = cloud.length === 0 && changes.length === 0

  if (empty)
    return (
      <div className="grid h-60 place-content-center rounded-lg border-2 border-dashed border-steel px-6 text-center text-[15px] text-ink-2">
        <p>Облако пустое.</p>
        <p>Здесь появится то, что описано в тексте.</p>
      </div>
    )
  const live = servers.some((server) => !server.ghost) && !door.ghost
  const port = door.attrs?.from_port
  return (
    <div className="flex min-h-73 flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 text-[15px]">
          <p className="flex items-center gap-1.5 font-semibold text-wan">
            <Users aria-hidden className="size-4.5" />
            Покупатели идут на порт 443
          </p>
          {live && (
            <p className={cx('flex items-center gap-1 text-sm', port === '443' ? 'text-ok' : 'text-bad')}>
              {port === '443' ? <Check aria-hidden className="size-4" strokeWidth={2.5} /> : <X aria-hidden className="size-4" strokeWidth={2.5} />}
              {port === '443' ? 'дверь открыта, проходят' : `открыт только ${port}, не проходят`}
            </p>
          )}
        </div>
        <Piece show={bucket.attrs !== undefined} ghost={bucket.ghost} action={bucket.action} className="flex shrink-0 items-center gap-2 border-ink-3 px-2.5 py-1.5 text-sm">
          <FolderArchive aria-hidden className="size-5" strokeWidth={1.7} />
          <span className="leading-tight">
            Бакет
            <span className="block font-mono text-[13px]">media</span>
          </span>
        </Piece>
      </div>

      <div className={cx('relative flex flex-1 flex-col gap-2 rounded-lg border-2 p-2 pt-1', net.ghost ? 'border-dashed border-steel' : 'border-ink-2')}>
        <Mark action={net.action} />
        <p className="text-sm">
          <b className="font-semibold">{net.attrs ? 'Сеть' : 'Сети нет'}</b> {net.attrs && <span className="font-mono text-[13px] text-ink-2">10.0.0.0/24</span>}
        </p>
        <div className={cx('rounded-md border bg-wan-soft/45 p-2 pt-1', net.ghost ? 'border-dashed border-steel' : 'border-wan/40')}>
          <div className="flex flex-wrap items-center justify-between gap-x-2 text-[13px]">
            <span className="flex items-center gap-1 text-ink-2">
              <Globe aria-hidden className="size-3.5" />
              подсеть с дорогой в интернет
            </span>
            {door.attrs && (
              <motion.span
                key={port}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={cx('relative flex items-center gap-1 rounded border bg-paper px-1.5 font-medium', door.ghost ? 'border-dashed border-ink-3' : port === '443' ? 'border-ok/50 text-ok' : 'border-bad/50 text-bad')}
              >
                <DoorOpen aria-hidden className="size-3.5" />
                порт {port}
                {door.action && <span className={cx('-mr-1 ml-0.5 rounded px-1 font-mono text-[13px] leading-4 font-bold', MARK[door.action].look)}>{MARK[door.action].sign}</span>}
              </motion.span>
            )}
          </div>
          <div className="mt-2 grid min-h-17 grid-cols-3 gap-2">
            <AnimatePresence>
              {servers.map(({ address, ghost, action, attrs }) => {
                const size = text(attrs?.instance_type) ?? ''
                return (
                  <Piece key={address} show ghost={ghost} action={action} className="flex flex-col items-center justify-center border-office/50 bg-office-soft px-1 py-1.5 text-center leading-tight text-office">
                    <Server aria-hidden className="size-5" strokeWidth={1.7} />
                    <span className="text-sm font-semibold">{attrs?.tags}</span>
                    <span className="font-mono text-[13px]">{size}</span>
                    <span aria-hidden className="mt-0.5 flex gap-0.5">
                      {Array.from({ length: MEMORY[size] ?? 1 }, (_, index) => (
                        <span key={index} className="h-1.5 w-2 rounded-[2px] bg-office" />
                      ))}
                    </span>
                  </Piece>
                )
              })}
            </AnimatePresence>
          </div>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-2">
          {(['eu-central-1a', 'eu-central-1b'] as const).map((zone) => (
            <div key={zone} className={cx('rounded-md border p-2 pt-1', net.ghost ? 'border-dashed border-steel' : 'border-line bg-sunken')}>
              <p className="flex items-center gap-1 text-[13px] text-ink-2">
                <Lock aria-hidden className="size-3.5 shrink-0" />
                для базы, зона {zone.at(-1)}
              </p>
              <div className="mt-1.5 min-h-14">
                {text(db.attrs?.availability_zone) === zone && (
                  <Piece show ghost={db.ghost} action={db.action} className="flex items-center gap-2 border-guest/50 bg-guest-soft px-2 py-1.5 leading-tight text-guest">
                    <Database aria-hidden className="size-5 shrink-0" strokeWidth={1.7} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">база {text(db.attrs?.db_name)}</span>
                      {!db.ghost && <span className={cx('block text-[13px] tabular-nums', orders === 0 && 'font-semibold text-bad')}>{orders === 0 ? 'пусто: 0 заказов' : `${orders} заказов`}</span>}
                    </span>
                  </Piece>
                )}
                {moveTo === zone && (
                  <Piece show ghost action="create" className="flex items-center gap-2 border-guest/50 px-2 py-1.5 text-sm text-guest">
                    <Database aria-hidden className="size-5 shrink-0" strokeWidth={1.7} />
                    пустая база
                  </Piece>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Piece({ show, ghost, action, className, children }: { show: boolean; ghost: boolean; action: Action | undefined; className: string; children: ReactNode }) {
  if (!show) return null
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: ghost ? 0.75 : 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.22 }}
      className={cx('relative rounded-md border', className, ghost && 'border-dashed! border-ink-3! bg-paper!')}
    >
      <Mark action={action} />
      {children}
    </motion.div>
  )
}
