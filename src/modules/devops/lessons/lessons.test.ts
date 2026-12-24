import type { Lesson } from '@/modules/path/types'
import { testLessons } from '@/modules/path/lessons/rules.test-helper'

testLessons('devops', import.meta.glob<{ lesson: Lesson }>(['./*.ts', '!./*.test.ts'], { eager: true }))
