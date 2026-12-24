import { describe, expect, it } from 'vitest'
import { downloadTime, duration, megabytes, sizeText } from './logic'

describe('время загрузки', () => {
  it('100 Мбит/с - это 12,5 МБ/с, и 100 МБ идут 8 секунд', () => {
    expect(megabytes(100)).toBe(12.5)
    expect(downloadTime({ tariff: 100, size: 100, files: 1, delay: 20 }).data).toBe(8)
  })
  it('сто мелких файлов дольше одного большого того же веса: ждать приходится сто раз', () => {
    const one = downloadTime({ tariff: 100, size: 100, files: 1, delay: 50 })
    const many = downloadTime({ tariff: 100, size: 1, files: 100, delay: 50 })
    expect(many.data).toBe(one.data)
    expect(many.wait).toBe(one.wait * 100)
  })
  it('быстрый тариф не сокращает ожидание', () => {
    const files = { size: 0.1, files: 1000, delay: 50 }
    expect(downloadTime({ ...files, tariff: 1000 }).wait).toBe(downloadTime({ ...files, tariff: 10 }).wait)
  })
  it('пишет время словами', () => {
    expect(duration(8)).toBe('8 с')
    expect(duration(59.8)).toBe('1 мин')
    expect(duration(95)).toBe('1 мин 35 с')
    expect(duration(3600)).toBe('1 ч')
    expect(sizeText(5000)).toBe('5 ГБ')
  })
})
