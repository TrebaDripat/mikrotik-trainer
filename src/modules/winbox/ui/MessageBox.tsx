import { useEffect, useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { Button } from '@/shared/ui'
import { useApp } from '@/store'
import { clickTarget, saveComment } from '../engine/actions'
import { FOCUS, SUNKEN, WbButton } from './kit'
import { useEscape } from './Popup'
import { BUTTONS, TOOLS } from './texts'

/** Маленькое окно по центру макета. Пока оно открыто, остальное не нажимается, как у обычного окна Windows. */
function Modal({ label, onEscape, children }: { label: string; onEscape: () => void; children: ReactNode }) {
  useEscape(onEscape)
  // После закрытия фокус возвращается туда, где был. Запоминаем до отрисовки: autoFocus внутри окна успевает раньше эффекта.
  const [before] = useState(() => document.activeElement)
  useEffect(
    () => () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    },
    [before],
  )
  return (
    <div className="absolute inset-0 flex items-center justify-center p-4">
      <div role="alertdialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  )
}

const Title = ({ children }: { children: ReactNode }) => <p className="flex h-[21px] items-center bg-wb-title px-1.5 text-white">{children}</p>

/** Ошибка выглядит как окно WinBox и говорит по-английски, пояснение тренера - карточка приложения на русском. */
export function MessageBox() {
  const message = useApp((s) => s.message)
  if (!message) return null
  const close = () => clickTarget('msg/ok')
  // Сам WinBox говорит только по-английски: русский текст - всегда слова тренажёра, даже если он пришёл из проверки поля.
  if (message.kind === 'info' || /[а-яё]/i.test(message.text)) {
    return (
      <Modal label="Пояснение тренажёра" onEscape={close}>
        <div className="w-[380px] max-w-full rounded-xl border border-line bg-paper p-4 font-sans text-ink shadow-panel">
          <p className="flex items-center gap-2 text-[14px] font-semibold text-ink-2">
            <Info aria-hidden className="size-4" />
            Пояснение тренажёра
          </p>
          <p className="mt-2 text-[15px] leading-relaxed">{message.text}</p>
          <Button look="primary" data-wb="msg/ok" autoFocus onClick={close} className="mt-3">
            Понятно
          </Button>
        </div>
      </Modal>
    )
  }
  return (
    <Modal label="Error" onEscape={close}>
      <div className="w-[360px] max-w-full border border-black bg-wb-face shadow-[3px_3px_6px_rgb(0_0_0/0.35)]">
        <Title>Error</Title>
        <p className="px-3 pt-4 pb-3 break-words">{message.text}</p>
        <div className="flex justify-center pb-3">
          <button type="button" data-wb="msg/ok" autoFocus onClick={close} className={`h-[22px] min-w-20 border border-[#9a9a9a] bg-[#ebebeb] outline outline-[#2f2f2f] hover:bg-[#dcebf8] ${FOCUS}`}>
            OK
          </button>
        </div>
      </div>
    </Modal>
  )
}

/** Окошко Comment: подпись к записи, та самая строка «;;; текст» в списке. */
export function CommentWindow() {
  const comment = useApp((s) => s.commentFor)
  return comment ? <CommentForm key={`${comment.collection}/${comment.itemId}`} initial={comment.text} /> : null
}

function CommentForm({ initial }: { initial: string }) {
  const [text, setText] = useState(initial)
  const cancel = () => useApp.getState().setCommentFor(null)
  return (
    <Modal label="Comment" onEscape={cancel}>
      <form
        className="border border-black bg-wb-face"
        onSubmit={(event) => {
          event.preventDefault()
          saveComment(text)
        }}
      >
        <Title>Comment</Title>
        <div className="flex gap-2 p-2">
          <input type="text" data-wb="comment/text" aria-label="Comment" autoFocus value={text} spellCheck={false} autoComplete="off" onChange={(event) => setText(event.target.value)} className={`h-[22px] w-64 px-1 ${SUNKEN} ${FOCUS}`} />
          <div className="flex flex-col gap-1">
            <WbButton target="comment/ok" label="OK" hint={TOOLS.comment.hint} main onPress={() => saveComment(text)} />
            <WbButton target="comment/cancel" {...BUTTONS.cancel} onPress={cancel} />
          </div>
        </div>
      </form>
    </Modal>
  )
}
