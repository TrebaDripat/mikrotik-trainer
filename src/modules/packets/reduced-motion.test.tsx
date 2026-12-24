import { act, render, screen, waitFor, within } from '@testing-library/react'
import { MotionConfig } from 'framer-motion'
import { expect, it } from 'vitest'
import { useApp } from '@/store'
import PacketsModule from '.'

// Отдельный файл: framer-motion спрашивает систему о движении один раз, при первом рендере.
window.matchMedia = ((query: string) => ({ matches: query.includes('prefers-reduced-motion'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia

const show = (scenarioId: 'dhcp' | 'masquerade') => {
  act(() => useApp.getState().setPackets({ scenarioId, step: 1, dhcpReply: 'all' }))
  render(
    <MotionConfig reducedMotion="user">
      <PacketsModule />
    </MotionConfig>,
  )
}
/** Полёт длится больше секунды: если за это время всё на местах, значит, никто не летел. */
const atOnce = { timeout: 250 }

it('без анимации посылка сразу стоит у получателя', async () => {
  show('dhcp')
  const holder = screen.getByRole('group', { name: 'Посылка: Offer' }).parentElement!
  await waitFor(() => expect(holder.style.transform).toBe('none'), atOnce)
})

it('без анимации старый адрес сразу лежит зачёркнутым над новым', async () => {
  show('masquerade')
  const parcel = screen.getByRole('group', { name: 'Посылка: Запрос сайту' })
  await waitFor(() => expect(within(parcel).getByRole('deletion').style.transform).toBe('scale(0.83)'), atOnce)
  expect(within(parcel).getByRole('insertion')).toHaveTextContent('203.0.113.10:51514')
})
