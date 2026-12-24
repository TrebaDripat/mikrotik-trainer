import { useSyncExternalStore } from 'react'
import { trackInfo, type TrackId } from '@/shared/tracks'
import { useApp } from '@/store'
import { MODULES, type ModuleId } from './modules'

/** Раздел лежит в адресе (#/winbox), а внутри раздела может быть страница (#/path/mask): работают «Назад», закладки и обновление. */
const parts = () => location.hash.replace(/^#\//, '').split('/')
/** Адреса нет - открываем начало того направления, в котором были в прошлый раз. */
const readModule = (): ModuleId => MODULES.find((module) => module.id === parts()[0])?.id ?? trackInfo(useApp.getState().track).home
const readPage = (): string => parts()[1] ?? ''

export const moduleHref = (id: ModuleId) => `#/${id}`

export function goToModule(id: ModuleId) {
  location.hash = moduleHref(id)
}

/** Куда ведёт переключатель: туда, где в этом направлении остановились, а в первый раз - в его начало. */
export const trackHref = (track: TrackId, places: Partial<Record<TrackId, string>>) => places[track] ?? moduleHref(trackInfo(track).home)

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

export const useModuleId = (): ModuleId => useSyncExternalStore(subscribe, readModule)
/** Страница внутри раздела: id урока. Пусто - начало раздела. */
export const useModulePage = (): string => useSyncExternalStore(subscribe, readPage)
