import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react'
import { lessonHref, lessonInfo, type LessonId } from '@/shared/lessons'

export interface Why {
  /** Что это. */
  what: string
  /** Зачем это придумали. */
  why: string
  /** Что было бы без этого. */
  without: string
  /** Урок, где об этом подробно. */
  lesson: LessonId
}

/** «Что это, зачем и что без этого»: ответ новичку до того, как он начнёт щёлкать. heading - вопрос раздела, если он ещё нигде не написан. */
export function WhyPanel({ heading, text, open, onToggle }: { heading?: string; text: Why; open: boolean; onToggle: () => void }) {
  const Icon = open ? ChevronUp : ChevronDown
  const lesson = lessonInfo(text.lesson)
  return (
    <section aria-label="Что это и зачем" className="rounded-xl border border-line bg-paper px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        {heading ? <h2 className="text-xl leading-tight font-semibold">{heading}</h2> : <p className="text-[17px] font-semibold">Что это и зачем</p>}
        <button type="button" aria-expanded={open} onClick={onToggle} className="-mr-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[15px] font-medium text-ink-2 transition-colors duration-150 hover:bg-ink/8 hover:text-ink">
          {open ? 'Свернуть' : heading ? 'Что это и зачем' : 'Развернуть'}
          <Icon aria-hidden className="size-4" />
        </button>
      </div>
      {open && (
        <>
          <dl className="mt-2 grid gap-x-8 gap-y-3 min-[720px]:grid-cols-3">
            {[
              ['Что это', text.what],
              ['Зачем', text.why],
              ['Без этого', text.without],
            ].map(([title, body]) => (
              <div key={title}>
                <dt className="text-[15px] font-semibold">{title}</dt>
                <dd className="text-[16px] leading-relaxed">{body}</dd>
              </div>
            ))}
          </dl>
          <a href={lessonHref(text.lesson)} className="mt-2.5 inline-flex items-center gap-1.5 text-[15px] font-medium underline underline-offset-4 hover:bg-tape-soft">
            Подробно в уроке «{lesson.title}»
            <ArrowRight aria-hidden className="size-4" />
          </a>
        </>
      )}
    </section>
  )
}
