import { describe, expect, it } from 'vitest'
import { PLAN } from '@/shared/net/plan'
import { decide } from './logic'

const BRANCH = '192.168.99.20'

describe('свой или чужой', () => {
  it('при верной маске камера - сосед, а сайт и второй офис идут через шлюз', () => {
    expect(decide(PLAN.cameraAddress, 24)).toEqual({ ownNet: '192.168.88.0', targetNet: '192.168.88.0', same: true, hand: 'neighbour', works: true })
    expect(decide(PLAN.siteAddress, 24)).toMatchObject({ hand: 'gateway', works: true })
    expect(decide(BRANCH, 24)).toMatchObject({ hand: 'gateway', works: true })
  })
  it('слишком широкая маска: второй офис кажется соседом, и пакет не доходит', () => {
    expect(decide(BRANCH, 16)).toMatchObject({ same: true, hand: 'neighbour', works: false })
  })
  it('с широкой маской сайт и камера ещё работают, поэтому ошибку не замечают', () => {
    expect(decide(PLAN.siteAddress, 16)).toMatchObject({ hand: 'gateway', works: true })
    expect(decide(PLAN.cameraAddress, 16)).toMatchObject({ hand: 'neighbour', works: true })
  })
  it('слишком узкая маска: и камера чужая, и шлюз чужой, отдать некому', () => {
    expect(decide(PLAN.cameraAddress, 25)).toMatchObject({ ownNet: '192.168.88.128', targetNet: '192.168.88.0', hand: 'nobody', works: false })
  })
})
