import { lazy, Suspense, useEffect } from 'react'
import { workInfo, type LineId, type WorkId } from '@/shared/devops/works'
import { useSessionState } from '@/shared/session'
import { Segmented, WhyPanel, type Why } from '@/shared/ui'
import { useApp } from '@/store'

const STANDS = [
  { value: 'image', label: 'Сборка образа' },
  { value: 'pipeline', label: 'Конвейер' },
  { value: 'rollout', label: 'Выкатка' },
  { value: 'infra', label: 'Облако из текста' },
] as const satisfies readonly { value: LineId; label: string }[]

/** Каждый стенд лежит в своей папке и открывается отдельным куском. */
const VIEWS = {
  image: lazy(() => import('./image')),
  pipeline: lazy(() => import('./pipeline')),
  rollout: lazy(() => import('./rollout')),
  infra: lazy(() => import('./infra')),
}

const WHY: Record<LineId, Why> = {
  image: {
    what: 'Образ собирается по строкам Dockerfile, слой за слоем. Что не изменилось, берётся готовым с прошлого раза.',
    why: 'Собирают его десятки раз в день: на ноутбуке и в конвейере. Порядок строк решает, ждать секунды или минуты.',
    without: 'Каждая правка в одной букве качает и ставит всё заново, а в готовый образ едут инструменты, которые покупателям не нужны.',
    lesson: 'image-layers',
  },
  pipeline: {
    what: 'Конвейер — робот, который проводит каждую правку через одни и те же шаги: проверить, собрать, выкатить.',
    why: 'Человек забывает, торопится и устаёт к пятнице. Робот делает одинаково каждый раз и останавливает плохое, пока его не увидели покупатели.',
    without: 'Выкатка зависит от того, кто сегодня на работе, а ошибки находят покупатели.',
    lesson: 'pipeline-file',
  },
  rollout: {
    what: 'Выкатка — замена старой версии новой, пока магазин работает. Делать это можно по-разному.',
    why: 'Одни способы проще и дешевле, другие прячут замену от людей и дают вернуться за секунду. Выбирают по тому, чего стоит ошибка.',
    without: 'Магазин закрывают на обновление или одной кнопкой показывают ошибку сразу всем.',
    lesson: 'deploy-ways',
  },
  infra: {
    what: 'Серверы, сеть и база описаны текстом. Программа сравнивает текст с облаком и делает недостающее.',
    why: 'Текст лежит в Git: видно, кто и зачем поменял, и можно поднять второй такой же набор. А план показывает, что изменится, до того как изменится.',
    without: 'Настройки живут в голове того, кто щёлкал мышкой два года назад, и повторить их не может никто.',
    lesson: 'terraform-plan',
  },
}

/** На каком стенде делают это задание. */
const STAND_OF: Partial<Record<WorkId, LineId>> = {
  'image-fast': 'image',
  'image-slim': 'image',
  'pipeline-catch': 'pipeline',
  'rollout-zero': 'rollout',
  'rollout-canary': 'rollout',
  'infra-first': 'infra',
  'infra-drift': 'infra',
}

/** «Конвейер выпуска»: четыре стенда о том, как правка доезжает до покупателей. */
export default function DeliveryModule() {
  const line = useApp((s) => s.line)
  const setLine = useApp((s) => s.setLine)
  // Прочитали и свернули - больше не раскрываем: на узком экране панель занимает четверть высоты.
  const [open, setOpen] = useSessionState('delivery-why', () => true)
  const pending = useApp((s) => s.pendingDevWork)
  useEffect(() => {
    if (!pending || workInfo(pending).place !== 'delivery') return
    const { requestDevWork } = useApp.getState()
    requestDevWork(null)
    setLine(STAND_OF[pending] ?? 'image')
  }, [pending, setLine])

  const View = VIEWS[line]
  return (
    <div className="mx-auto max-w-[1408px] space-y-4 px-4 py-4 sm:px-6">
      <h1 className="sr-only">Конвейер выпуска</h1>
      <Segmented label="Стенд" options={[...STANDS]} value={line} onChange={setLine} />
      <WhyPanel text={WHY[line]} open={open} onToggle={() => setOpen(!open)} />
      <Suspense fallback={<div className="h-96" />}>
        <View />
      </Suspense>
    </div>
  )
}
