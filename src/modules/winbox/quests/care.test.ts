import { beforeEach, describe, expect, it } from 'vitest'
import { RELEASES } from '@/core/router/firmware'
import { stateAfter } from '@/core/router/presets'
import type { RosVersion } from '@/core/router/types'
import { useApp } from '@/store'
import { clickTarget, currentCtx, currentSnapshot, openWindow, setField, startQuest } from '../engine/actions'
import { finishQuest, playQuest } from '../engine/driver'
import { dialogDef, questDef, windowDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

const app = () => useApp.getState()
const progress = (version: RosVersion) => {
  const { stage, mistake } = questProgress(questDef('care', version), currentSnapshot())
  return { stage: stage.id, mistake }
}
const confirmAll = (version: RosVersion, stageId: string) => questDef('care', version).stages.find((stage) => stage.id === stageId)!.steps.forEach((step) => app().confirmStep(step.id))
const status = (dialog: string) => dialogDef(dialog).status!({ channel: 'stable' }, currentCtx(), null)[0]

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe.each(['v6', 'v7'] as const)('квест «Копия, часы и обновление» в %s', (version) => {
  it('проходится до конца и приводит к эталону', () => {
    playQuest('care', version)
    expect(app().config).toEqual(stateAfter('care', version))
    expect(app().completed).toEqual({ [`care:${version}`]: true })
  })

  it('копию без пароля просит переделать, и «Показать» её переделывает', () => {
    startQuest('care', version)
    openWindow('files')
    clickTarget('win:files/file/btn:backup')
    setField('dlg:backup/field:dontEncrypt', true)
    app().leaveQuest()
    clickTarget('dlg:backup/btn:backup')
    const { files } = app().config
    startQuest('care', version)
    app().changeConfig((config) => ({ ...config, files }))
    expect(progress(version)).toMatchObject({ stage: 'backup', mistake: expect.stringContaining('открытым текстом') })
    finishQuest()
    expect(app().completed).toEqual({ [`care:${version}`]: true })
  })

  it('часы: пустой список серверов и забытая галочка', () => {
    startQuest('care', version)
    app().changeConfig((config) => ({ ...config, files: stateAfter('care', version).files, ntp: { enabled: true, servers: [] } }))
    confirmAll(version, 'download')
    expect(progress(version)).toMatchObject({ stage: 'ntp', mistake: expect.stringContaining('pool.ntp.org') })
    app().changeConfig((config) => ({ ...config, ntp: { enabled: false, servers: ['pool.ntp.org'] } }))
    expect(progress(version).mistake).toContain('Enabled')
  })

  it('Download ставит версию только после перезагрузки, и квест это понимает', () => {
    app().setVersion(version)
    app().loadConfig({ ...stateAfter('care', version), firmware: { system: 'old', boot: 'old' } })
    openWindow('packages')
    clickTarget('win:packages/packages/btn:check-for-updates')
    expect(status('check-for-updates')).toBe('New version is available')
    clickTarget('dlg:check-for-updates/btn:download')
    expect(status('check-for-updates')).toMatch(/^Downloaded/)
    const shown = () => windowDef('packages').tabs[0]!.list!.rows(currentCtx())[0]!.cells.version
    expect(shown()).toBe(RELEASES[version].old)
    clickTarget('menu:system')
    clickTarget('menu:system.reboot')
    clickTarget('dlg:reboot/btn:ok')
    expect(shown()).toBe(RELEASES[version].fresh)
    expect(app().config.firmware).toEqual({ system: 'new', boot: 'old' })
  })

  it('без интернета обновления не видно', () => {
    app().setVersion(version)
    app().loadConfig({ ...stateAfter('care', version), dhcpClients: [], firmware: { system: 'old', boot: 'old' } })
    expect(status('check-for-updates')).toMatch(/^ERROR/)
  })
})

describe('SNTP Client в v6', () => {
  it('адреса и имена лежат в разных полях, а хранятся вместе', () => {
    const def = dialogDef('ntp-client')
    const saved = def.save({ enabled: true, primary: '203.0.113.53', secondary: '0.0.0.0', names: ['pool.ntp.org'], servers: [] }, currentCtx(), 'ntp-client').config
    expect(saved.ntp.servers).toEqual(['203.0.113.53', 'pool.ntp.org'])
    app().loadConfig(saved)
    expect(def.load!('ntp-client', currentCtx())).toMatchObject({ primary: '203.0.113.53', secondary: '0.0.0.0', names: ['pool.ntp.org'] })
  })
})
