import { goToModule } from '@/app/navigation'
import { workInfo, type WorkId } from '@/shared/devops/works'
import { useApp } from '@/store'

/** Вставить команду в учебный терминал. Enter нажимает ученик: он должен видеть, что запускает. */
export function openInTerminal(command: string) {
  useApp.getState().requestCommand(command)
  goToModule('terminal')
}

/** Открыть поломку или задание, где эту ошибку чинят руками. */
export function openWork(id: WorkId) {
  useApp.getState().requestDevWork(id)
  goToModule(workInfo(id).place)
}
