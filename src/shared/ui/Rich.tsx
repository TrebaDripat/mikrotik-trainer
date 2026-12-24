import { createContext, use, type ReactNode } from 'react'
import { cx } from '@/shared/cx'
import { AddressChip } from './AddressChip'
import { MenuPath } from './MenuPath'
import { TermWord } from './TermWord'

/**
 * `Слово из WinBox`, **ударение**, [[слово из словаря]] или [[id|свой текст]],
 * IP-адрес с маской или портом и знаками после него, MAC-адрес, имя через дефис: bridge-lan, Wi-Fi.
 */
const TOKEN = /`([^`]+)`|\*\*([^*]+)\*\*|\[\[([^\]|]+)(?:\|([^\]]+))?\]\]([.,;:!?)»]*)|\b([\dA-F]{2}(?::[\dA-F]{2}){5})\b|\b(\d{1,3}(?:\.\d{1,3}){3})(?:\/(\d{1,2}))?(?::(\d{1,5}))?([.,;:)»]*)|\b[A-Za-z\d]+(?:-[A-Za-z\d]+)+/g

/** Что значат обратные кавычки: words - слова из окон WinBox, code - команды и файлы. Задаёт оболочка по направлению. */
export const RichMode = createContext<'words' | 'code'>('words')

/** Команда, файл или ключ посреди фразы. Короткое не рвётся, длинное переносится. */
export const Code = ({ children, className }: { children: string; className?: string }) => (
  <code className={cx('rounded bg-ink/8 px-1.5 py-0.5 font-mono text-[0.88em] text-ink [overflow-wrap:anywhere]', children.length <= 28 && 'whitespace-nowrap', className)}>{children}</code>
)

/** Текст с разметкой: слова из WinBox выделены, `Bridge > Ports` рисуется дорогой, IP-адреса - плашками, слова словаря открываются. */
export function Rich({ text }: { text: string }) {
  const mode = use(RichMode)
  const parts: ReactNode[] = []
  let at = 0
  for (const match of text.matchAll(TOKEN)) {
    const [whole, word, strong, term, termText, termTail, mac, ip, mask, port, tail] = match
    parts.push(text.slice(at, match.index))
    at = match.index + whole.length
    if (word && mode === 'code') parts.push(<Code key={at}>{word}</Code>)
    else if (word?.includes(' > ')) parts.push(<MenuPath key={at} path={word.split(' > ')} className="whitespace-nowrap" />)
    else if (word) parts.push(<b key={at} className={word.includes(' ') ? 'font-semibold text-ink' : 'font-semibold whitespace-nowrap text-ink'}>{word}</b>)
    else if (strong) parts.push(<strong key={at} className="font-semibold text-ink">{strong}</strong>)
    else if (mac) parts.push(<span key={at} className="font-mono text-[0.92em] whitespace-nowrap">{mac}</span>)
    else if (term)
      parts.push(
        // Точка не отрывается от слова, на которое можно нажать.
        <span key={at} className={termTail ? 'whitespace-nowrap' : undefined}>
          <TermWord id={term}>{termText}</TermWord>
          {termTail}
        </span>,
      )
    else
      parts.push(
        // Имя интерфейса не рвётся на дефисе, а точка не отрывается от адреса.
        <span key={at} className="whitespace-nowrap">
          {ip === undefined ? (
            whole
          ) : mask === '0' ? (
            // 0.0.0.0/0 - не чей-то адрес, а «любой»: плашка с подсказкой «адреса ещё нет» здесь соврала бы.
            <span className="font-mono text-[0.92em]">0.0.0.0/0</span>
          ) : (
            <AddressChip ip={ip} mask={mask === undefined ? undefined : Number(mask)} port={port} />
          )}
          {tail}
        </span>,
      )
  }
  parts.push(text.slice(at))
  return <>{parts}</>
}
