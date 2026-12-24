import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Size } from '../logic/floor'

/**
 * Внутренний размер блока в пикселях. До первого замера null: сцену рисуем сразу на своих местах,
 * а не там, где она была бы при другой ширине. fallback нужен там, где измерить нельзя (тесты).
 */
export function useSize<T extends HTMLElement>(fallback: Size): [RefObject<T | null>, Size | null] {
  const ref = useRef<T>(null)
  const [size, setSize] = useState<Size | null>(null)
  const { width, height } = fallback
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const read = () => {
      const next = { width: node.clientWidth || width, height: node.clientHeight || height }
      setSize((old) => (old && old.width === next.width && old.height === next.height ? old : next))
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(node)
    return () => observer.disconnect()
  }, [width, height])
  return [ref, size]
}
