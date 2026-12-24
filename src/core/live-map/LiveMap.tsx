import { cx } from '@/shared/cx'

/**
 * Живая мини-схема сети. Ставится в правую колонку тренажёра WinBox (ширина 300-420 px, высота по содержимому).
 * Сама следит за хранилищем: завершён квест - запускает проверочные пакеты, поменялись настройки - пересчитывает узлы.
 */
export function LiveMap({ className }: { className?: string }) {
  return <section aria-label="Живая схема сети" className={cx('rounded-xl border border-line bg-paper p-4 text-ink-2', className)}>Живая схема сети: в работе.</section>
}
