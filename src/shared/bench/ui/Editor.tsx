import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Save } from 'lucide-react'
import type { Bench } from '../createBench'
import type { EditFile } from '../types'

const BUTTON = 'inline-flex h-9 items-center gap-2 rounded-md px-3 text-[15px] font-medium transition-colors duration-150'

/** Редактор вместо экрана, как nano: файл, поле и две кнопки внизу. */
export function Editor<S>({ useBench, file }: { useBench: Bench<S>; file: EditFile }) {
  const [text, setText] = useState(file.text)
  const active = useBench((s) => s.active)
  const { saveFile, closeEditor } = useBench.getState()
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => area.current?.focus({ preventScroll: true }), [])

  const work = active && useBench.def(active.id)
  const step = work?.kind === 'learn' ? work.steps[active!.step] : undefined
  const ready = step?.file && step.file.path === file.path ? step.file.text : null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="flex justify-between gap-4 bg-[#d8e2e7] px-4 py-1 font-mono text-[13px] text-ink">
        <span className="max-sm:hidden">GNU nano 7.2</span>
        <span className="truncate">{file.path}</span>
        <span>{file.fresh ? 'New File' : text === file.text ? '' : 'Modified'}</span>
      </p>
      {file.locked && <p className="px-4 pt-2 text-[15px] text-[#ff9d94]">Файл открыт только для чтения: у тебя нет права писать сюда. Выйди и открой его через sudo.</p>}
      <textarea
        ref={area}
        aria-label={`Текст файла ${file.path}`}
        value={text}
        readOnly={file.locked}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.ctrlKey && event.code === 'KeyO' && !file.locked) {
            event.preventDefault()
            saveFile(text)
          }
        }}
        spellCheck={false}
        autoCapitalize="off"
        wrap="off"
        className="min-h-40 flex-1 resize-none bg-transparent px-4 py-3 font-mono text-[14px] leading-6 text-white caret-tape outline-none focus-visible:shadow-none focus-visible:outline-none"
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-white/12 bg-[#1e2d37] px-3 py-2">
        <button type="button" disabled={file.locked} onClick={() => saveFile(text)} className={`${BUTTON} bg-white text-ink hover:bg-ground disabled:opacity-40`}>
          <Save aria-hidden className="size-4" />
          Сохранить и выйти
        </button>
        {ready !== null && text !== ready && (
          <button type="button" onClick={() => setText(ready)} className={`${BUTTON} bg-tape text-ink hover:bg-[#f2c400]`}>
            <ClipboardPaste aria-hidden className="size-4" />
            Вставить готовый текст
          </button>
        )}
        <button type="button" onClick={closeEditor} className={`${BUTTON} text-steel hover:bg-white/12 hover:text-white`}>
          Выйти без сохранения
        </button>
        <p className="text-sm text-steel max-[1240px]:hidden">В настоящем nano: Ctrl+O, Enter, потом Ctrl+X</p>
      </div>
    </div>
  )
}
