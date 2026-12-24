import { completeGit, GIT_MANUAL, runGit } from '@/core/git/run'
import { callProgram } from '../run'
import type { Command } from '../types'

export const topic = 'Версии проекта'

export const commands: Record<string, Command> = { git: { manual: GIT_MANUAL, run: (ctx) => runGit(ctx, callProgram), complete: completeGit } }
