import type { Machine } from '@/core/shell/types'
import { FS_TEXT, isError, remove as removeFile, textOf, writeFile } from '@/core/shell/fs'
import { laptop, text, withFiles } from '@/core/shell/machine'
import type { RunResult } from '@/shared/bench/types'
import { applyText, type Report } from './apply'
import { brainUp } from './draft'
import { MANIFESTS } from './manifests'
import { change, tick } from './tick'
import type { Cluster } from './types'

/** Ноутбук, с которого говорят с кластером. Часы у них общие. */

const FOLDER = '/home/dev/shop-k8s'
const KUBECONFIG = `apiVersion: v1
kind: Config
clusters:
  - name: shop
    cluster:
      server: https://10.0.0.11:6443
contexts:
  - name: dev@shop
    context:
      cluster: shop
      user: dev
current-context: dev@shop
users:
  - name: dev
    user:
      token: учебный-ключ-настоящего-здесь-нет
`

/** Ноутбук dev@laptop с kubectl: открыта папка ~/shop-k8s, в ней манифесты магазина. files добавляют или заменяют файлы. */
export function kubeLaptop({ cluster, files = {} }: { cluster: Cluster; files?: Record<string, string> }): Machine {
  const base = laptop()
  const m: Machine = { ...base, now: cluster.now, cwd: FOLDER, oldCwd: '/home/dev', packages: { ...base.packages, kubectl: '1.38.0-1.1' }, kube: cluster }
  const mine = (body: string, mode = 0o644) => text(body, { owner: 'dev', mode, days: 3 })
  const path = (name: string) => (name.startsWith('/') ? name : `${FOLDER}/${name}`)
  return withFiles(m, { '/home/dev/.kube/config': mine(KUBECONFIG, 0o600), ...Object.fromEntries(Object.entries({ ...MANIFESTS, ...files }).map(([name, body]) => [path(name), mine(body)])) })
}

/** Файл, который открывает kubectl edit: после сохранения это правка объекта, а не файл на диске. */
const DRAFT = /^\/tmp\/kubectl-edit-\d+\.yaml$/
export const draftPath = (m: Machine) => `/tmp/kubectl-edit-${100_000 + (Math.floor(m.now / 1000) % 900_000)}.yaml`

function finishEdit(m: Machine, path: string, source: string): { m: Machine; out: string; code: number } {
  const gone = removeFile(m, path, 'root')
  const clean = isError(gone) ? m : gone
  if (!m.kube || !brainUp(m.kube)) return { m: clean, out: 'Unable to connect to the server: dial tcp 10.0.0.11:6443: i/o timeout\n', code: 1 }
  if (source.split('\n').every((line) => !line.trim() || line.startsWith('#'))) return { m: clean, out: 'Edit cancelled, saved file was empty.\n', code: 0 }
  let report: Report = { out: '', err: '', said: [], changed: 0, failed: false }
  const kube = change(m.kube, (c) => {
    report = applyText(c, source, path, 'edit')
  })
  if (report.failed) return { m: clean, out: `${report.err}тренажёр: настоящий kubectl снова открыл бы редактор, а здесь правка отброшена. Набери kubectl edit ещё раз\n`, code: 1 }
  return report.changed === 0 ? { m: clean, out: 'Edit cancelled, no changes made.\n', code: 0 } : { m: { ...clean, kube }, out: report.out + report.err, code: 0 }
}

/** Кластер догоняет часы ноутбука: пока ученик думал, время шло. */
export function catchUp(m: Machine): Machine {
  if (!m.kube) return m
  const next: Machine = { ...m, kube: tick(m.kube, m.now - m.kube.now) }
  const draft = Object.keys(m.disk).find((path) => DRAFT.test(path))
  return draft ? finishEdit(next, draft, textOf(m, draft)).m : next
}

export const tickMachine = (m: Machine, ms: number): Machine => catchUp({ ...m, now: m.now + ms })

/** Сохранить файл из редактора. Для kubectl edit это сразу правка кластера, и ответ говорит, что из неё вышло. */
export function saveKube(m: Machine, path: string, body: string, user = m.user): RunResult<Machine> {
  const later = catchUp({ ...m, now: m.now + 20_000 })
  if (DRAFT.test(path)) {
    const { m: state, out, code } = finishEdit(later, path, body)
    return { state, out, code }
  }
  const next = writeFile(later, path, body, user)
  return isError(next) ? { state: m, out: `[ Error writing ${path}: ${FS_TEXT[next]} ]`, code: 1 } : { state: next, out: '', code: 0 }
}
