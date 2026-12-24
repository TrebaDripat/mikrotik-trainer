import type { RosVersion } from '@/core/router/types'
import type { InfoField } from '../engine/types'

/** Поле, которое в WinBox есть, а в тренажёре только показывает обычное значение. */
export const grey = (key: string, label: string, value: string, hint: string, versions?: RosVersion[]): InfoField<object> => ({ kind: 'info', key, label, value: () => value, hint, versions })
