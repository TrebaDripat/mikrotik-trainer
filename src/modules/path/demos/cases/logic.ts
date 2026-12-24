import { CASES, type CaseFile } from './data'

/** Что ученик уже сделал в одном деле: открытые проверки по порядку и названная причина. */
export interface Progress {
  opened: number[]
  cause: number | null
}

export const FRESH: Progress = { opened: [], cause: null }

/** Открытую проверку второй раз не записывают. */
export const open = (progress: Progress, check: number): Progress => (progress.opened.includes(check) ? progress : { ...progress, opened: [...progress.opened, check] })

export const isSolved = (file: CaseFile, progress: Progress | undefined) => progress?.cause === file.right

export const solvedCount = (all: Record<string, Progress>) => CASES.filter((file) => isSolved(file, all[file.id])).length
