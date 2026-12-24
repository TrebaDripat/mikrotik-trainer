/** Сколько качаются файлы. Модель нарочно простая: файлы идут по одному, служебные данные не в счёт. */
export interface Download {
  /** Тариф, Мбит/с. */
  tariff: number
  /** Размер одного файла, МБ. */
  size: number
  files: number
  /** Задержка туда и обратно, мс. */
  delay: number
}

/** Обменов «запрос - ответ» на каждый файл: договориться о соединении и попросить файл. */
export const TALKS = 2

/** В байте восемь бит. */
export const megabytes = (megabits: number) => megabits / 8

export interface Time {
  /** Едут сами данные, секунды. */
  data: number
  /** Ждём ответов, секунды. */
  wait: number
}

export const downloadTime = ({ tariff, size, files, delay }: Download): Time => ({
  data: (size * files) / megabytes(tariff),
  wait: (files * TALKS * delay) / 1000,
})

const short = (value: number) => (value < 10 ? Math.round(value * 10) / 10 : Math.round(value)).toLocaleString('ru-RU')

/** 95 -> «1 мин 35 с». */
export function duration(seconds: number): string {
  if (seconds < 0.1) return 'меньше 0,1 с'
  if (seconds < 59.5) return `${short(seconds)} с`
  const whole = Math.round(seconds)
  if (whole < 3600) return `${Math.floor(whole / 60)} мин${whole % 60 ? ` ${whole % 60} с` : ''}`
  const minutes = Math.round(seconds / 60)
  return `${Math.floor(minutes / 60)} ч${minutes % 60 ? ` ${minutes % 60} мин` : ''}`
}

export const sizeText = (mb: number) => (mb >= 1000 ? `${short(mb / 1000)} ГБ` : `${short(mb)} МБ`)
export const speedText = (tariff: number) => megabytes(tariff).toLocaleString('ru-RU', { maximumFractionDigits: 1 })
