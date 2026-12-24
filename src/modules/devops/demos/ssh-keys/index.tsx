import { useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { BrickWall, Check, FileKey, FileText, KeyRound, Laptop, ListChecks, Minus, Server, SquareTerminal, Wrench, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich, Segmented } from '@/shared/ui'
import { attempt, DOORS, doorState, FINE, type DoorState, type World } from './logic'

const DOOR: Record<DoorState, { icon: LucideIcon; look: string; word: string }> = {
  passed: { icon: Check, look: 'bg-ok-soft text-ok', word: 'да' },
  stopped: { icon: X, look: 'bg-bad-soft text-bad', word: 'остановились здесь' },
  ahead: { icon: Minus, look: 'bg-sunken text-ink-3', word: 'не дошли' },
}

/** Файл на своей машине: что это и, если его можно испортить, переключатель. */
function Thing({ icon: Icon, name, about, children }: { icon: LucideIcon; name: string; about: string; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line py-2 first:border-t-0">
      <span className="flex min-w-0 flex-1 basis-30 items-start gap-2">
        <Icon aria-hidden className="mt-0.5 size-4.5 shrink-0 text-ink-2" strokeWidth={1.9} />
        <span className="min-w-0 leading-snug">
          <b className="block font-mono text-[14px] font-semibold">{name}</b>
          <span className="block text-[14px] text-ink-2">{about}</span>
        </span>
      </span>
      {children}
    </li>
  )
}

function Machine({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border border-line px-3 pt-2 pb-1">
      <h4 className="flex items-center gap-2 text-[15px] font-semibold">
        <Icon aria-hidden className="size-5" strokeWidth={1.9} />
        {title}
      </h4>
      <ul>{children}</ul>
    </section>
  )
}

/** Две машины с ключами и четыре двери между ними: ученик портит что-нибудь одно и читает настоящий ответ SSH. */
export default function SshKeys() {
  // Первый кадр - самый частый отказ: открытый ключ забыли положить на сервер.
  const [world, setWorld] = useState<World>({ ...FINE, placed: false })
  const { stopped, lines, means, repair } = attempt(world)
  const change = (patch: Partial<World>) => setWorld({ ...world, ...patch })

  return (
    <div className="space-y-3.5">
      <div className="grid items-start gap-3 min-[720px]:grid-cols-2">
        <Machine icon={Laptop} title="Твой ноутбук">
          <Thing icon={FileKey} name="id_ed25519" about="закрытый ключ, права на файл">
            <Segmented label="Права закрытого ключа" options={[{ value: '600', label: '600' }, { value: '644', label: '644' }]} value={world.mode} onChange={(mode) => change({ mode })} />
          </Thing>
          <Thing icon={KeyRound} name="id_ed25519.pub" about="открытый ключ, копию кладут на сервер" />
          <Thing icon={FileText} name="known_hosts" about="отпечаток сервера">
            <Segmented
              label="Что ноутбук знает о сервере"
              options={[
                { value: 'known', label: 'знаком' },
                { value: 'new', label: 'новый' },
                { value: 'changed', label: 'другой' },
              ]}
              value={world.host}
              onChange={(host) => change({ host })}
            />
          </Thing>
        </Machine>
        <Machine icon={Server} title="Сервер shop-1">
          <Thing icon={BrickWall} name="firewall" about="экран перед портом 22">
            <Segmented label="Экран перед портом 22" options={[{ value: 'open', label: 'пускает' }, { value: 'closed', label: 'закрыт' }]} value={world.firewall} onChange={(firewall) => change({ firewall })} />
          </Thing>
          <Thing icon={SquareTerminal} name="ssh" about="служба на порту 22">
            <Segmented label="Служба ssh" options={[{ value: 'up', label: 'работает' }, { value: 'down', label: 'выключена' }]} value={world.service} onChange={(service) => change({ service })} />
          </Thing>
          <Thing icon={ListChecks} name="authorized_keys" about="кого сюда пускать">
            <Segmented label="Открытый ключ на сервере" options={[{ value: 'yes', label: 'ключ лежит' }, { value: 'no', label: 'пусто' }]} value={world.placed ? 'yes' : 'no'} onChange={(value) => change({ placed: value === 'yes' })} />
          </Thing>
        </Machine>
      </div>

      <div className="grid gap-3 min-[720px]:grid-cols-[218px_minmax(0,1fr)]">
        <ol aria-label="Четыре двери" className="space-y-1.5 text-[15px]">
          {DOORS.map(({ id, ask }) => {
            const { icon: Icon, look, word } = DOOR[doorState(id, stopped)]
            return (
              <li key={id} className={cx('flex min-h-9 items-center gap-2 rounded-lg px-2.5 font-medium transition-colors duration-200', look)}>
                <Icon aria-hidden className="size-4 shrink-0" strokeWidth={3} />
                {ask}
                <span className="sr-only">{word}</span>
              </li>
            )
          })}
        </ol>
        <motion.div key={lines.join('|')} initial={{ opacity: 0.35 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="min-h-40 min-w-0 overflow-x-auto rounded-lg bg-ink px-4 py-3 font-mono text-[13px] leading-[1.55] whitespace-pre-wrap text-white">
          <p>
            <span className="text-steel">dev@laptop:~$</span> ssh deploy@10.0.0.11
          </p>
          {lines.map((line, index) => (
            // Рамка из «@» не переносится: на узком экране её можно сдвинуть пальцем.
            <p key={index} className={line.startsWith('@') ? 'whitespace-pre' : '[overflow-wrap:anywhere]'}>
              {line}
            </p>
          ))}
        </motion.div>
      </div>

      <div role="status" className="min-h-[6.2em] max-w-[72ch] space-y-2 text-[16px]">
        <p>
          <Rich text={means} />
        </p>
        {repair && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Button size="sm" className={cx('h-auto min-h-9 max-w-full py-1 whitespace-normal', repair.code && 'font-mono')} onClick={() => setWorld(repair.world)}>
              <Wrench aria-hidden className="size-4 shrink-0" />
              {repair.label}
            </Button>
            <span className="text-[15px] text-ink-2">{repair.where}</span>
          </p>
        )}
      </div>
    </div>
  )
}
