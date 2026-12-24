import { isPracticeDone } from '@/modules/path/practice'
import type { Practice } from '@/modules/path/types'
import type { PathView } from '@/modules/path/ui/view'
import { WORKS } from '@/shared/devops/works'
import { DEV_ART } from './ui/DevArt'
import { ReleaseMap } from './ui/ReleaseMap'

export const DEVOPS_VIEW: PathView = {
  title: 'С нуля до DevOps-инженера',
  intro: 'Двенадцать ступеней: от «что такое сервер» до ночного дежурства. Тот же порядок, что и в сетях: сначала беда из жизни, потом что это и почему так устроено, потом то же самое руками. Сети знать не обязательно, но если знаешь, будет легче.',
  ways: [
    { href: '#/terminal', name: 'Терминал', text: 'учебный сервер: осмотреться, настроить, починить' },
    { href: '#/git', name: 'Git', text: 'коммиты и ветки, которые видно' },
    { href: '#/delivery', name: 'Конвейер', text: 'собрать образ, проверить правку, выкатить без остановки' },
    { href: '#/cluster', name: 'Кластер', text: 'Kubernetes: выключить сервер и посмотреть, что будет' },
    { href: '#/oncall', name: 'Дежурство', text: 'графики, журналы и телефон, который звонит' },
    { href: '#/notes', name: 'Шпаргалка', text: 'команды, коды ошибок и слова под рукой' },
  ],
  works: (level) =>
    WORKS.filter((work) => work.level === level).map((work) => {
      const practice: Practice = { to: 'work', id: work.id, text: '' }
      const kind = work.kind === 'learn' ? '' : work.place === 'oncall' ? 'Дежурство: ' : 'Поломка: '
      return { key: work.id, title: `${kind}${work.title}`, fix: work.kind === 'fix', practice, done: (state) => isPracticeDone(practice, state) }
    }),
  Hero: ReleaseMap,
  art: DEV_ART,
}
