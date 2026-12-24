import { useState } from 'react'
import { Wrench } from 'lucide-react'
import { Button, Panel, PlainTalk, Segmented } from '@/shared/ui'
import { useApp } from '@/store'
import { CHECKS, FAULT_IDS, runCheck, settingsOf, type CheckId, type FaultId } from '../logic/faults'
import { FAULT_TEXT } from '../texts/faults'
import { ChainHeader } from './ChainHeader'
import { CheckLane } from './CheckLane'
import { ScreenPanel } from './ScreenPanel'

/** «Лаборатория ошибок»: сломай одну настройку и смотри, на каком узле встанет пакет. */
export function FaultsSection() {
  const fault = useApp((state) => state.subnets.fault)
  const setSubnets = useApp((state) => state.setSubnets)
  const settings = settingsOf(fault)
  const runs = { ping: runCheck('ping', settings), site: runCheck('site', settings) }
  const lastStep = (check: CheckId) => runs[check].steps.length - 1

  // При открытии показываем итог, а не полёт: сначала видно, чем всё кончилось, потом ученик сам жмёт на проверку.
  const [index, setIndex] = useState<Record<CheckId, number>>({ ping: lastStep('ping'), site: lastStep('site') })
  /** Номер запуска: новый номер пересоздаёт дорожку, и пакет снова стартует от компьютера. */
  const [lap, setLap] = useState<Record<CheckId, number>>({ ping: 0, site: 0 })

  const start = (check: CheckId) => {
    setIndex((old) => ({ ...old, [check]: 0 }))
    setLap((old) => ({ ...old, [check]: old[check] + 1 }))
  }
  // Сломали или починили - обе проверки бегут сразу: разница между ними и есть ответ.
  const choose = (next: FaultId) => {
    setSubnets({ fault: next })
    CHECKS.forEach(start)
  }
  const text = FAULT_TEXT[fault]

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl leading-tight font-semibold">{text.headline}</h2>
        <p className="mt-1 text-[15px] text-ink-2">{text.broken}</p>
      </div>
      <Segmented label="Что сломать" options={FAULT_IDS.map((id) => ({ value: id, label: FAULT_TEXT[id].tab }))} value={fault} onChange={choose} />

      <Panel className="px-4 pt-6 pb-2 sm:px-5">
        <div className="min-[1400px]:pl-[208px]">
          <ChainHeader settings={settings} />
        </div>
        {CHECKS.map((check) => (
          <CheckLane
            key={`${check}-${lap[check]}`}
            run={runs[check]}
            index={index[check]}
            autoPlay={lap[check] > 0}
            onIndex={(next) => setIndex((old) => ({ ...old, [check]: next }))}
            onStart={() => start(check)}
          />
        ))}
      </Panel>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <ScreenPanel fault={fault} finished={{ ping: index.ping >= lastStep('ping'), site: index.site >= lastStep('site') }} />
        <Panel className="p-5">
          <h3 className="text-xl font-semibold">Как чинить</h3>
          {text.fix.length > 0 ? (
            <>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-[15px] marker:font-semibold">
                {text.fix.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
              <Button look="primary" className="mt-4" onClick={() => choose('none')}>
                <Wrench aria-hidden className="size-4" />
                Починить
              </Button>
            </>
          ) : (
            <p className="mt-2 text-[15px] text-ink-2">Чинить нечего. Выбери поломку сверху и смотри, на каком узле встанет пакет.</p>
          )}
        </Panel>
      </div>
      <PlainTalk>
        <p>{text.plain}</p>
      </PlainTalk>
    </div>
  )
}
