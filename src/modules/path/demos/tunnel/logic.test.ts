import { describe, expect, it } from 'vitest'
import { PLAN } from '@/shared/net/plan'
import { seenByIsp, stepsOf } from './logic'

describe('туннель', () => {
  it('без VPN пакет с серым адресом теряется у провайдера', () => {
    expect(stepsOf('plain').at(-1)).toMatchObject({ at: 'isp', lost: true })
  })
  it('через VPN тот же адрес камеры доезжает до камеры', () => {
    expect(stepsOf('vpn').find((step) => step.at === 'camera')).toMatchObject({ inner: { to: PLAN.cameraAddress }, outer: null })
  })
  it('провайдер видит только концы туннеля', () => {
    const last = stepsOf('vpn').length - 1
    expect(seenByIsp('vpn', 1)).toBeNull()
    expect(seenByIsp('vpn', last)).toMatchObject({ from: PLAN.outsideAddress, to: PLAN.wanAddress })
    expect(JSON.stringify(seenByIsp('vpn', last))).not.toContain(PLAN.cameraAddress)
  })
  it('без VPN провайдер читает адрес камеры', () => {
    expect(seenByIsp('plain', 1)).toMatchObject({ to: PLAN.cameraAddress })
  })
})
