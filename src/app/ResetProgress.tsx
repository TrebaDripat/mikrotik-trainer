import { useId, useRef } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/shared/ui'
import { useApp } from '@/store'

/** Чистый лист: уроки, квесты, заявки, роутер и окна WinBox. Выбранная версия и место в учебных разделах - не прогресс, они остаются. */
export function resetProgress() {
  const { version, packets, subnets } = useApp.getState()
  useApp.setState({ ...useApp.getInitialState(), version, packets, subnets }, true)
}

export function ResetProgress() {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const close = () => dialog.current?.close()
  return (
    <>
      <button
        type="button"
        aria-label="Сбросить прогресс"
        title="Сбросить прогресс"
        onClick={() => dialog.current?.showModal()}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-steel transition-colors duration-150 hover:bg-white/10 hover:text-white"
      >
        <RotateCcw aria-hidden className="size-[18px]" />
      </button>
      <dialog ref={dialog} closedby="any" aria-labelledby={title} className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl bg-paper p-6 text-ink shadow-panel backdrop:bg-ink/60">
        <h2 id={title} className="text-xl font-semibold">
          Сбросить прогресс?
        </h2>
        <p className="mt-2 text-[17px] leading-relaxed">Отметки об уроках, квестах и заявках исчезнут, а роутер в тренажёре снова станет пустым. Вернуть это нельзя.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button onClick={close}>Оставить как есть</Button>
          <Button
            look="primary"
            onClick={() => {
              resetProgress()
              close()
            }}
          >
            Сбросить
          </Button>
        </div>
      </dialog>
    </>
  )
}
