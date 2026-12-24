import { Suspense } from 'react'
import { MotionConfig } from 'framer-motion'
import { cx } from '@/shared/cx'
import { MODULES } from './modules'
import { moduleHref, useModuleId } from './navigation'

/** Временная оболочка каркаса: её заменяет задача T4. */
export function App() {
  const current = useModuleId()
  const active = MODULES.find((module) => module.id === current) ?? MODULES[0]
  const View = active.view
  return (
    <MotionConfig reducedMotion="user">
      <header className="flex h-14 items-center gap-1 bg-ink px-4">
        <nav className="flex gap-1" aria-label="Разделы">
          {MODULES.map((module) => (
            <a key={module.id} href={moduleHref(module.id)} aria-current={module.id === current ? 'page' : undefined} className={cx('rounded-md px-3 py-1.5 text-[15px] font-medium', module.id === current ? 'bg-tape text-ink' : 'text-steel hover:text-white')}>
              {module.title}
            </a>
          ))}
        </nav>
      </header>
      <main>
        <Suspense fallback={<p className="p-6 text-ink-2">Загружаю раздел…</p>}>
          <View />
        </Suspense>
      </main>
    </MotionConfig>
  )
}
