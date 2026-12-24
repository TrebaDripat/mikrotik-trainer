import { create } from 'zustand'

/** Элемент макета, на который ученик навёл мышь или поставил фокус: тренер показывает его пояснение. */
export interface FocusInfo {
  kind: 'menu' | 'tab' | 'button' | 'field'
  label: string
  hint?: string
  /** Отличие от другой версии RouterOS. */
  diff?: string
}

/** Сюда макет сообщает о фокусе, отсюда читает панель тренера. В общее хранилище не идёт: это след мыши, а не данные. */
export const useWbFocus = create<{ info: FocusInfo | null; show: (info: FocusInfo | null) => void }>()((set) => ({
  info: null,
  show: (info) => set({ info }),
}))
