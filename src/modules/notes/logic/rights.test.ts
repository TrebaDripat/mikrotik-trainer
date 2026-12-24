import { describe, expect, it } from 'vitest'
import { byLetters, digits, inWords, letters, readMode, warning } from './rights'

describe('считалка прав', () => {
  it.each([
    ['640', 0o640],
    ['0755', 0o755],
    ['rw-r-----', 0o640],
    ['-rw-r----- 1 root shop 89 Feb 10 10:15 /etc/shop/app.env', 0o640],
    ['drwxr-xr-x 2 deploy deploy 4096 Nov 16 10:15 .ssh', 0o755],
    ['-------r-- 1 a b 0 c', 0o004],
    ['chmod 600 id_ed25519', 0o600],
  ])('читает «%s»', (text, mode) => {
    expect(readMode(text)).toBe(mode)
  })

  it('недописанное и невозможное не принимает', () => {
    for (const text of ['', '64', '888', '6400', 'rw-r--', 'привет']) expect(readMode(text), text).toBeNull()
  })

  it('цифры, буквы и команда говорят об одном: любые права читаются обратно', () => {
    for (let mode = 0; mode < 512; mode++) {
      expect(readMode(digits(mode))).toBe(mode)
      expect(readMode(letters(mode))).toBe(mode)
    }
    expect(byLetters(0o640)).toBe('u=rw,g=r,o=')
    expect(byLetters(0o755)).toBe('u=rwx,g=rx,o=rx')
  })

  it('словами: у файла и папки одни и те же буквы значат разное', () => {
    expect(inWords(0o640, false)).toEqual(['Владелец читает и меняет', 'Группа только читает', 'Остальным нельзя ничего'])
    expect(inWords(0o755, true)).toEqual(['Владелец видит список, кладёт и убирает файлы, входит', 'Группа видит список, входит', 'Остальные видят список, входят'])
  })

  it('останавливает там, где правят во вред', () => {
    expect(warning(0o777, false)).toContain('любая программа')
    expect(warning(0o666, true)).toContain('любая программа')
    expect(warning(0o644, false)).toContain('для пароля или ключа')
    expect(warning(0o640, true)).toContain('не хватает `x`')
    expect(warning(0o640, false)).toBeNull()
    expect(warning(0o755, true)).toBeNull()
  })
})
