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
      <p className="text-sm text-ink-2">Начни с любого: роутер станет таким, будто предыдущие пройдены. Твои настройки при этом сменятся.</p>
      {!next && <p className="text-[15px] font-semibold">В {version} пройдено всё. Переключи версию вверху и найди те же настройки в {other}.</p>}
      <ol className="divide-y divide-line border-t border-line">
        {QUESTS.map((quest) => {
          const done = completed[questKey(quest.id, version)] ?? false
          return (
            <li key={quest.id} aria-current={quest === next ? 'step' : undefined} className="grid grid-cols-[1.75rem_1fr_auto] items-center gap-x-3 py-2">
              <span aria-hidden className={cx('grid size-7 place-items-center rounded-md text-[15px] font-semibold tabular-nums', quest === next ? 'bg-tape' : done ? 'bg-ok-soft text-ok' : 'bg-ink/8 text-ink-2')}>
                {done ? <Check className="size-4.5" /> : quest.number}
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] leading-snug font-semibold">
                  <span className="sr-only">{quest.number}. </span>
                  {quest.title}
                </h3>
                {quest === next && <p className="text-sm text-ink-2">{quest.result}</p>}
                {done && <span className="sr-only">Пройден. </span>}
                {completed[questKey(quest.id, other)] && <p className="text-sm text-ink-2">Пройден в {other}</p>}
              </div>
              <Button look={quest === next ? 'primary' : 'secondary'} size="sm" className="min-h-9" aria-label={`${done ? 'Ещё раз' : 'Начать'}: ${quest.title}`} title={quest.result} onClick={() => beginQuest(quest.id, version)}>
                {done ? 'Ещё раз' : 'Начать'}
              </Button>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
