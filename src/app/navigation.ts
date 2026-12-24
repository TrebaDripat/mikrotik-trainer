import { useSyncExternalStore } from 'react'
import { MODULES, type ModuleId } from './modules'

/** Раздел лежит в адресе (#/winbox), а внутри раздела может быть страница (#/path/mask): работают «Назад», закладки и обновление. */
const parts = () => location.hash.replace(/^#\//, '').split('/')
const readModule = (): ModuleId => MODULES.find((module) => module.id === parts()[0])?.id ?? 'path'
const readPage = (): string => parts()[1] ?? ''

export const moduleHref = (id: ModuleId) => `#/${id}`

export function goToModule(id: ModuleId) {
  location.hash = moduleHref(id)
}

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

export const useModuleId = (): ModuleId => useSyncExternalStore(subscribe, readModule)
/** Страница внутри раздела: id урока. Пусто - начало раздела. */
export const useModulePage = (): string => useSyncExternalStore(subscribe, readPage)
