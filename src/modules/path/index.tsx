import { NET_VIEW } from './net-view'
import { PathPage } from './PathPage'

/** «Путь админа». */
export default function PathModule() {
  return <PathPage track="net" view={NET_VIEW} />
}
