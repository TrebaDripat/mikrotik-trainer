import type { ReactNode } from 'react'
import { ArrowRight, TriangleAlert } from 'lucide-react'
import { cx } from '@/shared/cx'
import { lessonHref, lessonInfo, type LessonId } from '@/shared/lessons'
import { Rich } from '@/shared/ui'
import { marks } from '../logic/line'

/** Мелочи, общие для карточек шпаргалки. */

export const linkLook = 'inline-flex min-h-9 items-center gap-1.5 text-left text-[15px] font-medium underline underline-offset-4 hover:bg-tape-soft'

export const LessonLink = ({ id }: { id: LessonId }) => (
  <a href={lessonHref(id)} className={linkLook}>
    Урок «{lessonInfo(id).title}»
    <ArrowRight aria-hidden className="size-4 shrink-0" />
  </a>
)

export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-5">
    <h3 className="text-[15px] font-semibold text-ink-2">{title}</h3>
    <div className="mt-1 max-w-[70ch] text-[16px] leading-relaxed">{children}</div>
  </section>
)

export const Care = ({ text }: { text: string }) => (
  <p className="mt-4 flex max-w-[72ch] gap-2.5 text-[16px] leading-relaxed">
    <TriangleAlert aria-hidden className="mt-1 size-4.5 shrink-0 text-bad" />
    <span>
      <b className="font-semibold text-bad">Осторожно.</b> <Rich text={text} />
    </span>
  </p>
)

/** В таблице колонки держатся на пробелах, поэтому она не переносится. Строке журнала перенос не вредит. */
const isTable = (lines: string[]) => lines.some((line) => /\S {2,}\S|\t/.test(line))

/** Кусок ответа программы. Чёрным обведено то, куда смотреть: отступ рисует тень, иначе разъехались бы колонки. */
export const Screen = ({ lines }: { lines: string[] }) => (
  <pre className={cx('mt-1.5 mb-2 rounded-lg border border-line bg-sunken px-3.5 py-2 font-mono text-[13px] leading-6 text-ink [scrollbar-width:thin]', isTable(lines) ? 'overflow-x-auto' : '[overflow-wrap:anywhere] whitespace-pre-wrap')}>
    {lines.map((line, index) => (
      <span key={index} className="block min-h-6">
        {marks(line).map(({ text, on }, at) =>
          on ? (
            <mark key={at} className="rounded-xs bg-ink text-white shadow-[0_0_0_2px_var(--color-ink)]">
              {text}
            </mark>
          ) : (
            text
          ),
        )}
      </span>
    ))}
  </pre>
)
