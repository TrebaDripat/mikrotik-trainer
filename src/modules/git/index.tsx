import { BenchLayout, TerminalView, WorkPanel } from '@/shared/bench'
import { useGit } from './bench'
import { GitPicture } from './GitPicture'

/** «Ветки Git»: сверху живая история и три полки, под ними терминал, рядом задание. */
export default function GitModule() {
  return (
    <>
      <h1 className="sr-only">Ветки Git</h1>
      <BenchLayout panel={<WorkPanel useBench={useGit} />} picture={<GitPicture />} terminal={<TerminalView useBench={useGit} title="dev@laptop, папка проекта shop" />} />
    </>
  )
}
