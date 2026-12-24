import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Activity, Blocks, Boxes, Code2, FlaskConical, GitBranch, Package, Rocket, Users, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { DEV_LEVELS, type DevLevelId } from '@/shared/devops/lessons'
import { lessonHref } from '@/shared/lessons'

interface Station {
  id: string
  name: string
  icon: LucideIcon
  /** Что здесь происходит с правкой и кто за это отвечает. */
  text: string
  /** Ступень, где об этом учат. */
  level: DevLevelId
}

const STATIONS: Station[] = [
  { id: 'code', name: 'Код', icon: Code2, text: 'Илья меняет цену доставки в программе и проверяет её на своём ноутбуке. Для покупателей пока ничего не изменилось.', level: 'culture' },
  { id: 'git', name: 'Git', icon: GitBranch, text: 'Правка ложится в общее хранилище. Видно, кто, что и зачем поменял, и в любой момент можно вернуться.', level: 'git' },
  { id: 'tests', name: 'Проверки', icon: FlaskConical, text: 'Робот сам запускает тесты. Не прошли — дальше правка не поедет, и Илья узнает об этом через две минуты, а не от покупателей.', level: 'delivery' },
  { id: 'image', name: 'Образ', icon: Package, text: 'Программа упаковывается вместе со всем, что ей нужно. Такая коробка одинаково работает на ноутбуке и на сервере.', level: 'containers' },
  { id: 'release', name: 'Выкатка', icon: Rocket, text: 'Новая версия встаёт на место старой по частям, чтобы магазин не закрывался ни на секунду.', level: 'delivery' },
  { id: 'servers', name: 'Серверы', icon: Boxes, text: 'Копии программы работают на нескольких серверах. Один сломался — остальные держат магазин, а кластер поднимает копию на другом.', level: 'kube' },
  { id: 'watch', name: 'Наблюдение', icon: Activity, text: 'Графики показывают, стало лучше или хуже. Если хуже, правку откатывают раньше, чем зазвонит телефон.', level: 'watch' },
  { id: 'people', name: 'Покупатели', icon: Users, text: 'Марина видит новую цену в магазине. Между строчкой кода и этой секундой прошло пятнадцать минут, и почти всё сделал конвейер.', level: 'career' },
]

/** Весь путь одной правки: чем занят DevOps, видно ещё до первого урока. */
export function ReleaseMap() {
  const [at, setAt] = useState(0)
  const still = useReducedMotion()
  const station = STATIONS[at]!
  const level = DEV_LEVELS.find((item) => item.id === station.level)!
  return (
    <section aria-label="Путь одной правки" className="rounded-xl border border-line bg-paper p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-[17px] font-semibold">
        <Blocks aria-hidden className="size-4.5 text-ink-2" />
        Чем занят DevOps: путь одной правки
      </h2>
      <ol className="relative mt-4 grid grid-cols-4 gap-y-4 min-[760px]:grid-cols-8">
        <span aria-hidden className="absolute top-[21px] right-[6%] left-[6%] h-1 rounded-full bg-ink/12 max-[759px]:hidden">
          <motion.span className="block h-full origin-left rounded-full bg-lan" initial={false} animate={{ scaleX: at / (STATIONS.length - 1) }} transition={{ duration: still ? 0 : 0.35, ease: 'easeOut' }} />
        </span>
        {STATIONS.map(({ id, name, icon: Icon }, index) => (
          <li key={id} className="relative">
            <button type="button" aria-pressed={index === at} onClick={() => setAt(index)} className="group flex w-full flex-col items-center gap-1.5 rounded-lg text-center">
              <span className={cx('grid size-11 place-items-center rounded-full border-2 transition-colors duration-200', index === at ? 'border-ink bg-tape text-ink' : index < at ? 'border-lan bg-lan text-white' : 'border-line bg-paper text-ink-2 group-hover:border-ink-3 group-hover:text-ink')}>
                <Icon aria-hidden className="size-5" strokeWidth={1.9} />
              </span>
              <span className={cx('text-[14px] leading-tight', index === at ? 'font-semibold' : 'text-ink-2 group-hover:text-ink')}>{name}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-t border-line pt-3">
        <p aria-live="polite" className="min-h-[4.6em] max-w-[62ch] flex-1 basis-72 text-[16px] leading-relaxed">
          {station.text}
        </p>
        <a href={lessonHref(level.lessons[0].id)} className="text-[15px] font-medium underline underline-offset-4 hover:bg-tape-soft">
          Ступень {level.number}. {level.title}
        </a>
      </div>
    </section>
  )
}
