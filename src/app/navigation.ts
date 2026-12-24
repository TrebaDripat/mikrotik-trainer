import { useSyncExternalStore } from 'react'
import { MODULES, type ModuleId } from './modules'

/** Раздел лежит в адресе (#/winbox): работают кнопка «Назад», закладки и обновление страницы. */
const readModule = (): ModuleId => MODULES.find((module) => module.id === location.hash.replace('#/', ''))?.id ?? 'packets'

export const moduleHref = (id: ModuleId) => `#/${id}`

export function goToModule(id: ModuleId) {
  location.hash = moduleHref(id)
}

export function useModuleId(): ModuleId {
  return useSyncExternalStore((notify) => {
    window.addEventListener('hashchange', notify)
    return () => window.removeEventListener('hashchange', notify)
  }, readModule)
}
