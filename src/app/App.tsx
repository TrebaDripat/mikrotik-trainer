import { Suspense, useEffect } from 'react'
import { motion, MotionConfig } from 'framer-motion'
import { trackInfo } from '@/shared/tracks'
import { RichMode } from '@/shared/ui'
import { useApp } from '@/store'
import { Header } from './Header'
import { ModuleBoundary } from './ModuleBoundary'
import { MODULES } from './modules'
import { useModuleId, useModulePage } from './navigation'

/** Раздел с диска открывается мгновенно, поэтому надпись появляется, только если он и правда задержался. */
function Loading() {
  return (
    <motion.p role="status" className="p-6 text-ink-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3, duration: 0.2 }}>
      Загружаю раздел…
    </motion.p>
  )
}

/** Оболочка: шапка с направлениями и вкладками и один открытый раздел. Поля страницы каждый раздел ставит сам. */
export function App() {
  const current = useModuleId()
  const page = useModulePage()
  const active = MODULES.find((module) => module.id === current) ?? MODULES[0]!
  const { track, title } = active
  const isPath = current === trackInfo(track).home
  const visit = useApp((state) => state.visit)
  const View = active.view

  useEffect(() => {
    // Уроки называют вкладку сами.
    if (!isPath) document.title = `${title} — ${trackInfo(track).brand}`
    // Новый раздел читают с начала, а не с того места, до которого долистали прошлый. Уроки помнят своё место сами.
    if (!isPath) document.documentElement.scrollTop = 0
  }, [title, track, isPath])

  // Переключатель направлений вернёт сюда же, а без адреса приложение откроется в этом направлении.
  useEffect(() => visit(track, `#/${current}${page && `/${page}`}`), [visit, track, current, page])

  useEffect(() => {
    // Разделы разной высоты: без вечной полосы прокрутки шапка прыгала бы на её ширину при каждом переходе.
    document.documentElement.style.overflowY = 'scroll'
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <Header current={active} />
      <main>
        <ModuleBoundary key={current}>
          <Suspense fallback={<Loading />}>
            <RichMode value={track === 'devops' ? 'code' : 'words'}>
              <View />
            </RichMode>
          </Suspense>
        </ModuleBoundary>
      </main>
    </MotionConfig>
  )
}
