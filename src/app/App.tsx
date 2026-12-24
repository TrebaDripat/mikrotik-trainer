import { Suspense, useEffect } from 'react'
import { motion, MotionConfig } from 'framer-motion'
import { Header } from './Header'
import { ModuleBoundary } from './ModuleBoundary'
import { MODULES } from './modules'
import { useModuleId } from './navigation'

/** Раздел с диска открывается мгновенно, поэтому надпись появляется, только если он и правда задержался. */
function Loading() {
  return (
    <motion.p role="status" className="p-6 text-ink-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3, duration: 0.2 }}>
      Загружаю раздел…
    </motion.p>
  )
}

/** Оболочка: шапка со вкладками и один открытый раздел. Поля страницы каждый раздел ставит сам. */
export function App() {
  const current = useModuleId()
  const active = MODULES.find((module) => module.id === current) ?? MODULES[0]
  const View = active.view

  useEffect(() => {
    document.title = `${active.title} — Сеть на пальцах`
    // Новый раздел читают с начала, а не с того места, до которого долистали прошлый. Уроки помнят своё место сами.
    if (active.id !== 'path') document.documentElement.scrollTop = 0
  }, [active.title, active.id])

  useEffect(() => {
    // Разделы разной высоты: без вечной полосы прокрутки шапка прыгала бы на её ширину при каждом переходе.
    document.documentElement.style.overflowY = 'scroll'
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <Header current={current} />
      <main>
        <ModuleBoundary key={current}>
          <Suspense fallback={<Loading />}>
            <View />
          </Suspense>
        </ModuleBoundary>
      </main>
    </MotionConfig>
  )
}
