import { PathPage } from '@/modules/path/PathPage'
import { DEVOPS_VIEW } from './view'

/** «Путь DevOps»: та же страница пути, что и у сетей, со своими словами, картинкой и ступенями. */
export default function DevopsModule() {
  return <PathPage track="devops" view={DEVOPS_VIEW} />
}
