import { useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Eye, EyeOff } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich, Segmented } from '@/shared/ui'
import { journal, peek, STARS, WAYS, type WayId } from './logic'

/** Окно с ответами программ: заголовок говорит, кто его видит. */
function Screen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="min-w-0 rounded-lg bg-ink text-white">
      <h4 className="border-b border-white/15 px-4 py-1.5 text-[14px] text-steel">{title}</h4>
      <div className="space-y-0.5 px-4 py-3 font-mono text-[14px] leading-6 [font-variant-ligatures:none] [overflow-wrap:anywhere] whitespace-pre-wrap">{children}</div>
    </section>
  )
}

const Command = ({ children }: { children: string }) => (
  <p>
    <span className="text-steel select-none">$ </span>
    {children}
  </p>
)

/** Строка ответа: звёздочки приглушены, утёкшее на красном. */
function Answer({ text, leaked }: { text: string; leaked: boolean }) {
  return (
    <motion.p key={text} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
      <span className={cx('box-decoration-clone rounded px-1.5 py-0.5', leaked ? 'bg-bad' : 'bg-white/15')}>{text}</span>
    </motion.p>
  )
}

/** Шаг конвейера печатает секрет по-разному, рядом видно, что из журнала достанет чужой. */
export default function SecretMask() {
  const [id, setId] = useState<WayId>('backwards')
  const way = WAYS.find((item) => item.id === id)!
  const stolen = peek(way)
  const Icon = stolen ? Eye : EyeOff

  return (
    <div className="space-y-4">
      <div className="text-[15px]">
        <p className="mb-1 font-medium">Как шаг печатает секрет</p>
        <Segmented label="Как шаг печатает секрет" options={WAYS.map(({ id: value, title }) => ({ value, label: title }))} value={id} onChange={setId} />
      </div>

      <div className="grid gap-4 min-[720px]:grid-cols-2">
        <Screen title="Журнал запуска, его видит вся команда">
          <Command>{`echo "$${way.name}"`}</Command>
          <Answer text={STARS} leaked={false} />
          <Command>{way.command}</Command>
          {journal(way).map((line) => (
            <Answer key={line} text={line} leaked={stolen !== null} />
          ))}
        </Screen>
        <Screen title="Что достанет из него чужой">
          {stolen ? (
            <>
              {stolen.command ? <Command>{stolen.command}</Command> : <p className="font-sans text-[15px] text-steel">Делать ничего не нужно, пароль напечатан как есть.</p>}
              <Answer text={stolen.gets} leaked />
            </>
          ) : (
            <p className="font-sans text-[15px] text-steel">Ничего. Из звёздочек секрет не вернуть.</p>
          )}
        </Screen>
      </div>

      <p role="status" className="flex min-h-[4.8em] max-w-[72ch] gap-2.5 text-[16px] min-[720px]:min-h-[3.2em]">
        <Icon aria-hidden className={cx('mt-1 size-4.5 shrink-0', stolen ? 'text-bad' : 'text-ok')} strokeWidth={2.25} />
        <span>
          <b className={cx('font-semibold', stolen ? 'text-bad' : 'text-ok')}>{stolen ? 'Утёк.' : 'Спрятан.'}</b> <Rich text={way.why} />
        </span>
      </p>
    </div>
  )
}
