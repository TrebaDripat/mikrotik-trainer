import { Fragment } from 'react'
import { Check, Copy, SquareTerminal, TriangleAlert } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, IconButton } from '@/shared/ui'
import { openInTerminal } from '../go'
import { lineOf, words, type Slot } from '../logic/line'
import { copyText, patchNotes, useNotes } from '../store'

/** Строка, которую скопируют: пример уже заменён своим. */
export const useLine = (run: string) => lineOf(run, useNotes((s) => s.own))

const useCopied = (text: string) => useNotes((s) => (s.copied?.text === text ? s.copied : null))

/** Значок «Скопировать»: на тёмной плашке команды и в строке списка. */
export function CopyIcon({ text, dark, inList }: { text: string; dark?: boolean; inList?: boolean }) {
  const copied = useCopied(text)
  const Icon = copied ? (copied.ok ? Check : TriangleAlert) : Copy
  return (
    <IconButton
      look="ghost"
      size="sm"
      // В списке то же действие есть на Enter и в карточке: семьдесят лишних остановок Tab не нужны.
      tabIndex={inList ? -1 : undefined}
      label={copied ? (copied.ok ? 'Скопировано' : 'Не вышло') : `Скопировать: ${text}`}
      onClick={() => copyText(text)}
      className={cx('size-9!', dark && 'text-steel! hover:bg-white/12! hover:text-white!')}
    >
      <Icon aria-hidden className="size-4" />
    </IconButton>
  )
}

/** Место для своего. Пример стоит на месте значения, но стоит начать печатать, и он уступает. */
function SlotInput({ name, value }: Slot) {
  const typed = useNotes((s) => s.own[name]) ?? ''
  return (
    <input
      value={typed}
      placeholder={value}
      aria-label={`Впиши своё: ${name}`}
      title={`Впиши своё: ${name}`}
      onChange={(event) => patchNotes({ own: { ...useNotes.getState().own, [name]: event.target.value } })}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      style={{ width: `calc(${(typed || value).length}ch + 2px)` }}
      className="h-9 max-w-full rounded-t-sm border-b-2 border-dashed border-tape bg-transparent text-white placeholder:text-white placeholder:opacity-100 hover:bg-white/10 focus:bg-white/15 focus:placeholder:opacity-60"
    />
  )
}

/** Ключ --no-pager не рвётся на дефисах, порт не отрывается от имени сайта. Совсем длинному слову деваться некуда, оно переносится. */
const Words = ({ run }: { run: string }) =>
  words(run).map((word, at) => (
    <Fragment key={at}>
      {at > 0 && ' '}
      <span className={word.reduce((sum, piece) => sum + (typeof piece === 'string' ? piece : piece.value).length, 0) <= 28 ? 'whitespace-nowrap' : undefined}>
        {word.map((piece, index) => (typeof piece === 'string' ? piece : <SlotInput key={index} {...piece} />))}
      </span>
    </Fragment>
  ))

/** Тёмная плашка с командой. Подчёркнутое жёлтым заменяют своим, копируется уже с ним. prompt - знак $ впереди: у строки файла его нет. */
export function CommandLine({ run, copy = true, prompt = true }: { run: string; copy?: boolean; prompt?: boolean }) {
  const line = useLine(run)
  const blocked = useCopied(line)?.ok === false
  return (
    <div className="flex items-start gap-1.5 rounded-lg bg-ink py-1 pr-1.5 pl-3.5 text-white">
      <p className={cx('min-w-0 flex-1 font-mono text-[14px] [overflow-wrap:anywhere]', run.includes('«') ? 'leading-9' : 'py-1 leading-7')}>
        {prompt && (
          <span aria-hidden className="text-steel select-none">
            ${' '}
          </span>
        )}
        {/* Буфер закрыт: поля убираем, чтобы строку можно было выделить целиком. */}
        {blocked ? <span className="select-all">{line}</span> : <Words run={run} />}
      </p>
      {copy && <CopyIcon text={line} dark />}
    </div>
  )
}

/** Главные кнопки под командой: забрать себе или попробовать на учебном сервере. */
export function LineButtons({ run, open }: { run: string; open?: boolean }) {
  const line = useLine(run)
  const copied = useCopied(line)
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2">
      <Button look="primary" onClick={() => copyText(line)} className="min-w-41">
        {copied?.ok ? <Check aria-hidden className="size-4.5" /> : <Copy aria-hidden className="size-4.5" />}
        {copied?.ok ? 'Скопировано' : 'Скопировать'}
      </Button>
      {open && (
        <Button onClick={() => openInTerminal(line)}>
          <SquareTerminal aria-hidden className="size-4.5" />В терминал
        </Button>
      )}
      <p className="text-sm text-ink-2">{copied?.ok === false ? 'Браузер не дал доступ к буферу. Выдели строку мышкой.' : run.includes('«') && 'Подчёркнутое замени своим: щёлкни и впиши.'}</p>
    </div>
  )
}
