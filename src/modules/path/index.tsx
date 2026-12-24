import { useEffect } from 'react'
import { useModulePage } from '@/app/navigation'
import { isLessonId, lessonInfo } from '@/shared/lessons'
import { useApp } from '@/store'
import { ExamPage } from './ui/ExamPage'
import { LessonPage } from './ui/LessonPage'
import { Rack } from './ui/Rack'

/** «Путь админа»: шкаф со ступенями, урок или общая проверка. */
export default function PathModule() {
  const page = useModulePage()
  const lesson = isLessonId(page) ? page : null
  const openLesson = useApp((state) => state.openLesson)

  useEffect(() => {
    // Урок сам помнит, где его читали. Остальные страницы открываются с начала.
    if (!lesson) document.documentElement.scrollTop = 0
    document.title = `${lesson ? lessonInfo(lesson).title : page === 'exam' ? 'Проверка знаний' : 'Путь админа'} — Сеть на пальцах`
    if (lesson) openLesson(lesson)
  }, [lesson, page, openLesson])

  if (lesson) return <LessonPage key={lesson} id={lesson} />
  return page === 'exam' ? <ExamPage /> : <Rack />
}
