import { useEffect, useRef } from 'react'
import { cx } from '@/shared/cx'
import { QUESTS, questKey } from '@/shared/quests'
import { useApp } from '@/store'
import { MODULES, type ModuleId } from './modules'
import { moduleHref } from './navigation'
import { ResetProgress } from './ResetProgress'

/** Сколько квестов пройдено в той версии RouterOS, которая выбрана сейчас. */
function QuestLights() {
  const version = useApp((state) => state.version)
  const completed = useApp((state) => state.completed)
  const passed = QUESTS.filter((quest) => completed[questKey(quest.id, version)])
  return (
    <p className="flex shrink-0 items-center gap-2.5 text-sm text-steel" title={`Пройдено квестов в RouterOS ${version}: ${passed.length} из ${QUESTS.length}`}>
      <span className="tabular-nums">
        <span className="max-xl:sr-only">Квесты </span>
        {version}: {passed.length} из {QUESTS.length}
      </span>
      <span aria-hidden className="flex gap-1 max-xl:hidden">
        {QUESTS.map((quest) => (
          <span key={quest.id} className={cx('size-2.5 rounded-[3px]', passed.includes(quest) ? 'bg-ok-soft' : 'bg-white/20')} />
        ))}
      </span>
    </p>
  )
}

export function Header({ current }: { current: ModuleId }) {
  const activeTab = useRef<HTMLAnchorElement>(null)
  // На узком экране вкладки листаются: открытая не должна прятаться за краем.
  useEffect(() => {
    // Скобки нужны: новые браузеры возвращают отсюда Promise, а React примет его за функцию очистки.
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [current])

  return (
    <header className="flex h-14 items-center gap-4 bg-ink px-4 max-xl:gap-3 max-xl:px-3 max-sm:gap-2 max-sm:pr-2 max-sm:pl-0">
      <p className="shrink-0 text-[17px] font-semibold text-white max-xl:text-[15px] max-[1080px]:hidden">Сеть на пальцах</p>
      <nav aria-label="Разделы" className="flex min-w-0 flex-1 gap-1 overflow-x-auto p-1 [scrollbar-width:none] max-sm:pl-4">
        {MODULES.map((module) => {
          const active = module.id === current
          return (
            <a
              key={module.id}
              ref={active ? activeTab : undefined}
              href={moduleHref(module.id)}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'inline-flex h-9 shrink-0 items-center rounded-sm px-3 text-[15px] font-medium whitespace-nowrap transition-colors duration-150 max-xl:px-2 max-xl:text-sm',
                active ? 'bg-tape text-ink' : 'text-steel hover:bg-white/10 hover:text-white',
              )}
            >
              {module.title}
            </a>
          )
        })}
      </nav>
      <QuestLights />
      <ResetProgress />
    </header>
  )
}
