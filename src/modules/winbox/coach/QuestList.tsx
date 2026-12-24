import { Check } from 'lucide-react'
import { cx } from '@/shared/cx'
import { questKey, QUESTS } from '@/shared/quests'
import { Button, Panel } from '@/shared/ui'
import { useApp } from '@/store'
import { beginQuest } from './state'

/** Шесть квестов по порядку. Лентой отмечен тот, с которого стоит продолжить. */
export function QuestList() {
  const version = useApp((s) => s.version)
  const completed = useApp((s) => s.completed)
  const other = version === 'v6' ? 'v7' : 'v6'
  const next = QUESTS.find((quest) => !completed[questKey(quest.id, version)])
  return (
    <Panel aria-label="Квесты" className="space-y-2 p-4 pb-1">
      <h2 className="text-[17px] font-semibold">Квесты</h2>
      <p className="text-sm text-ink-2">Начинать можно с любого: роутер станет таким, будто предыдущие уже пройдены. Твои настройки в макете при этом сменятся.</p>
      {!next && <p className="text-[15px] font-semibold">В {version} пройдено всё. Переключи версию вверху и найди те же настройки в {other}.</p>}
      <ol className="divide-y divide-line border-t border-line">
        {QUESTS.map((quest) => {
          const done = completed[questKey(quest.id, version)] ?? false
          return (
            <li key={quest.id} aria-current={quest === next ? 'step' : undefined} className="grid grid-cols-[1.75rem_1fr] gap-x-3 py-3">
              <span aria-hidden className={cx('grid size-7 place-items-center rounded-md text-[15px] font-semibold tabular-nums', quest === next ? 'bg-tape' : done ? 'bg-ok-soft text-ok' : 'bg-ink/8 text-ink-2')}>
                {done ? <Check className="size-4.5" /> : quest.number}
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] leading-snug font-semibold">
                  <span className="sr-only">{quest.number}. </span>
                  {quest.title}
                </h3>
                <p className="text-sm text-ink-2">{quest.result}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <Button look={quest === next ? 'primary' : 'secondary'} aria-label={`${done ? 'Пройти ещё раз' : 'Начать'}: ${quest.title}`} onClick={() => beginQuest(quest.id, version)}>
                    {done ? 'Пройти ещё раз' : 'Начать'}
                  </Button>
                  {done && <span className="font-semibold text-ok">Пройден</span>}
                  {completed[questKey(quest.id, other)] && <span className="text-ink-2">Пройден в {other}</span>}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
