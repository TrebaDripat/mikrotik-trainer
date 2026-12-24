import { useState } from 'react'
import { Check, Copy, FileText, SquareTerminal } from 'lucide-react'
import { copyText } from '@/shared/copy'
import type { LessonId } from '@/shared/lessons'
import { Button, IconButton, Rich } from '@/shared/ui'
import { openCommand } from '../practice'
import type { CommandPlace } from '../types'

const WHERE: Record<CommandPlace['where'], string> = { server: 'на сервере', laptop: 'на своём компьютере', cluster: 'там, где настроен kubectl', file: 'в файле' }

function CopyButton({ text }: { text: string }) {
  const [result, setResult] = useState<'ok' | 'no' | null>(null)
  const copy = async () => {
    setResult((await copyText(text)) ? 'ok' : 'no')
    setTimeout(() => setResult(null), 1600)
  }
  return (
    <IconButton look="ghost" size="sm" label={result === 'ok' ? 'Скопировано' : result === 'no' ? 'Не вышло: выдели строку мышкой' : 'Скопировать'} onClick={copy} className="text-steel! hover:bg-white/12! hover:text-white!">
      {result === 'ok' ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
    </IconButton>
  )
}

/** «Команды и файлы»: что набрать, где и на что смотреть в ответе. */
export function Commands({ places, from }: { places: CommandPlace[]; from: LessonId }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-paper">
      {places.map((place) => (
        <li key={place.task} className="space-y-2 px-4 py-3.5 sm:px-5">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span className="font-medium">
              <Rich text={place.task} />
            </span>
            <span className="text-[15px] text-ink-2">{WHERE[place.where]}</span>
          </p>
          <div className="flex items-start gap-2 rounded-lg bg-ink py-2 pr-2 pl-3.5 text-white">
            <div className="min-w-0 flex-1 overflow-x-auto font-mono text-[14px] leading-6 [scrollbar-width:thin]">
              {place.title && (
                <p className="flex items-center gap-1.5 text-steel">
                  <FileText aria-hidden className="size-3.5" />
                  {place.title}
                </p>
              )}
              {place.run.map((line, index) => (
                <p key={index} className="whitespace-pre">
                  {place.where !== 'file' && <span className="text-steel select-none">$ </span>}
                  {line || ' '}
                </p>
              ))}
            </div>
            <CopyButton text={place.run.join('\n')} />
          </div>
          {(place.note || place.open) && (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <p className="min-w-0 flex-1 basis-72 text-[16px] text-ink-2">{place.note && <Rich text={place.note} />}</p>
              {place.open && (
                <Button size="sm" className="min-h-9" onClick={() => openCommand(place.run[0]!, from)}>
                  <SquareTerminal aria-hidden className="size-4.5" />В терминал
                </Button>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
