import { useEffect } from 'react'
import { useModulePage } from '@/app/navigation'
import { isLessonId, lessonInfo } from '@/shared/lessons'
import { trackInfo, type TrackId } from '@/shared/tracks'
import { useApp } from '@/store'
import { ExamPage } from './ui/ExamPage'
import { LessonPage } from './ui/LessonPage'
import { Rack } from './ui/Rack'
import type { PathView } from './ui/view'

/** Путь одного направления: шкаф со ступенями, урок или общая проверка. */
export function PathPage({ track, view }: { track: TrackId; view: PathView }) {
  const page = useModulePage()
  const lesson = isLessonId(page) && lessonInfo(page).track === track ? page : null
  const openLesson = useApp((state) => state.openLesson)
  const { path, brand } = trackInfo(track)

  useEffect(() => {
    // Урок сам помнит, где его читали. Остальные страницы открываются с начала.
    if (!lesson) document.documentElement.scrollTop = 0
    document.title = `${lesson ? lessonInfo(lesson).title : page === 'exam' ? 'Проверка знаний' : path} — ${brand}`
    if (lesson) openLesson(lesson)
  }, [lesson, page, path, brand, openLesson])

  if (lesson) return <LessonPage key={lesson} id={lesson} />
  return page === 'exam' ? <ExamPage track={track} /> : <Rack track={track} view={view} />
}
