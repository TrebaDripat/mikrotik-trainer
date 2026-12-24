import type { Symptom, SymptomGroup } from '../types'
import { SERVER_SYMPTOMS } from './server'
import { SITE_SYMPTOMS } from './site'
import { WORK_SYMPTOMS } from './work'

export const SYMPTOM_GROUPS: readonly SymptomGroup[] = [...SERVER_SYMPTOMS, ...SITE_SYMPTOMS, ...WORK_SYMPTOMS]
export const SYMPTOMS: readonly Symptom[] = SYMPTOM_GROUPS.flatMap((group) => group.items)
