import { SHOP } from '@/core/shell/shop'
import { type Build, type Fault, type Step } from './build'
import { dockerfile, stagesOf, TAG } from './recipe'

export interface LogLine {
  text: string
  /** Секунды, прижатые к правому краю. */
  time?: string
  tone?: 'in' | 'cached' | 'bad'
}

export const IMAGE_NAME = `${SHOP.registry}/api:${SHOP.versions.next}`
/** Свежую основу Docker ищет, только когда его об этом просят. */
export const command = (last: Pick<Build, 'change'>) => `docker build ${last.change === 'base' ? '--pull ' : ''}-t ${IMAGE_NAME} .`

const FAULT_LOG: Record<Fault, string[]> = {
  list: ["0.612 ERROR: Could not open requirements file: [Errno 2] No such file or directory: 'requirements.txt'"],
  folder: ["0.612 ERROR: Could not open requirements file: [Errno 2] No such file or directory: 'requirements.txt'"],
  gcc: ['9.117   error: subprocess-exited-with-error', '…', "9.117       error: command 'gcc' failed: No such file or directory", '…'],
}

const seconds = (value: number) => `${value.toFixed(1)}s`

/** Ответ docker build теми же строками, какими его печатает настоящий Docker. */
export function buildLog(last: Build): LogLine[] {
  const stages = stagesOf(last.recipe)
  const bases = [...new Set(stages.map((stage) => TAG[stage.base]))]
  const work = last.steps.filter((step) => step.state !== 'note')
  const ran = work.filter((step) => step.state !== 'skipped')
  /** [build 2/4], [stage-1 3/4] или просто [3/5], если этап один. */
  const mark = (step: Step) => {
    const own = work.filter((other) => other.stage === step.stage)
    const name = stages.length === 1 ? '' : step.stage === 'build' ? 'build ' : 'stage-1 '
    return `[${name}${own.indexOf(step) + 1}/${own.length}]`
  }
  const source = (step: Step) => (step.id === 'from' ? `FROM docker.io/library/${step.line.split(' ')[1]}` : step.line)
  // Служебные шаги: сам Dockerfile, .dockerignore, папка проекта, по одному на каждую основу и запись образа.
  const total = work.length + bases.length + 4
  const passed = ran.length + bases.length + (last.fault ? 3 : 4)

  const lines: LogLine[] = [
    { text: `$ ${command(last)}`, tone: 'in' },
    { text: `[+] Building ${seconds(last.seconds)} (${last.fault ? passed : total}/${total})${last.fault ? '' : ' FINISHED'}`, time: 'docker:default' },
    { text: ' => [internal] load build definition from Dockerfile', time: '0.0s' },
    ...bases.map((base) => ({ text: ` => [internal] load metadata for docker.io/library/${base}`, time: seconds(last.prepare) })),
    { text: ' => [internal] load .dockerignore', time: '0.0s' },
    { text: ' => [internal] load build context', time: '0.0s' },
    ...ran.map((step): LogLine => {
      const cached = step.state === 'cached' && step.id !== 'from'
      return { text: ` => ${step.state === 'failed' ? 'ERROR ' : cached ? 'CACHED ' : ''}${mark(step)} ${source(step)}`, time: seconds(step.seconds), tone: step.state === 'failed' ? 'bad' : cached ? 'cached' : undefined }
    }),
  ]
  const broken = work.find((step) => step.state === 'failed')
  if (!broken || !last.fault) return [...lines, { text: ' => exporting to image', time: seconds(last.save) }, { text: ` => => naming to ${IMAGE_NAME}`, time: '0.0s' }]

  const file = dockerfile(last.recipe)
  const row = file.indexOf(broken.line)
  return [
    ...lines,
    { text: '------' },
    { text: ` > ${mark(broken)} ${broken.line}:` },
    ...FAULT_LOG[last.fault].map((text): LogLine => ({ text, tone: text.includes('rror: command') || text.includes('ERROR') ? 'bad' : undefined })),
    { text: '------' },
    { text: `Dockerfile:${row + 1}` },
    { text: '--------------------' },
    ...file.slice(Math.max(0, row - 2), row + 3).map((line, index) => {
      const number = Math.max(0, row - 2) + index
      return { text: `${String(number + 1).padStart(4)} | ${number === row ? '>>>' : '   '} ${line}` }
    }),
    { text: '--------------------' },
    { text: `ERROR: failed to build: failed to solve: process "/bin/sh -c ${broken.line.replace('RUN ', '')}" did not complete successfully: exit code: 1`, tone: 'bad' },
  ]
}

/** Что ответит контейнер из этого образа. */
export const runLog = (last: Build): LogLine[] =>
  last.run ? [{ text: `$ docker run --env-file .env.api ${IMAGE_NAME}`, tone: 'in' }, { text: last.run.text, tone: last.run.ok ? undefined : 'bad' }] : []
