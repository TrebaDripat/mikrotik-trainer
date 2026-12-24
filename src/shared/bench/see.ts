import type { Now } from './types'

/** Готовые условия для шагов: что ученик уже увидел или сделал. */

/** Хоть в одном ответе шага есть этот текст. */
export const saw = (text: string | RegExp) => (now: Now<unknown>) => now.ran.some(({ out }) => (typeof text === 'string' ? out.includes(text) : text.test(out)))

/** Удачно выполнена строка, похожая на образец. Нужна там, где ответ пустой или ничего не говорит. */
export const did = (line: RegExp) => (now: Now<unknown>) => now.ran.some((ran) => ran.code === 0 && line.test(ran.line))

/** Строка набрана, даже если закончилась ошибкой: на ошибку и смотрим. */
export const tried = (line: RegExp) => (now: Now<unknown>) => now.ran.some((ran) => line.test(ran.line))

export const all =
  <S>(...rules: ((now: Now<S>) => boolean)[]) =>
  (now: Now<S>) =>
    rules.every((rule) => rule(now))

export const any =
  <S>(...rules: ((now: Now<S>) => boolean)[]) =>
  (now: Now<S>) =>
    rules.some((rule) => rule(now))
