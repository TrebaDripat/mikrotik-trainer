import { useEffect, useRef } from 'react'
import { Rich } from '@/shared/ui'
import { tied } from '../scale'

/** Текст происшествия с разметкой: число не отрывается от своей единицы в конце строки. */
export const Words = ({ text }: { text: string }) => <Rich text={tied(text)} />

/** Экран сменился, и нажатая кнопка исчезла: фокус встаёт на заголовок, чтобы клавиатура не начинала с верха страницы. */
export function useArrival() {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus({ preventScroll: true }), [])
  return title
}

/** Заголовок не нажимают, поэтому рамка фокуса ему не нужна. */
export const QUIET = 'outline-none focus-visible:shadow-none focus-visible:outline-none'
