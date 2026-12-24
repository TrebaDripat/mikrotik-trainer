import type { Lesson } from '../types'
import { testLessons } from './rules.test-helper'

testLessons('net', import.meta.glob<{ lesson: Lesson }>(['./*.ts', '!./index.ts', '!./*.test.ts', '!./*.test-helper.ts'], { eager: true }))
