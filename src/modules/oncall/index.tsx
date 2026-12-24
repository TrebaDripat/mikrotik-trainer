import { useEffect } from 'react'
import { workInfo } from '@/shared/devops/works'
import { useApp } from '@/store'
import { INCIDENTS } from './catalog'
import { call, useShift } from './shift'
import { Call } from './ui/Call'
import { ShiftList } from './ui/ShiftList'
import { ShiftView } from './ui/ShiftView'

/** «Дежурство»: список смен, звонок, сама смена и её разбор. */
export default function OncallModule() {
  const shift = useShift((s) => s.shift)
  const pending = useApp((s) => s.pendingDevWork)
  // Урок попросил начать смену. Если она уже идёт, возвращаемся туда, где остановились.
  useEffect(() => {
    if (!pending || workInfo(pending).place !== 'oncall') return
    useApp.getState().requestDevWork(null)
    const now = useShift.getState().shift
    if (now?.id !== pending || now.read) call(pending)
  }, [pending])

  // Происшествие могли переименовать между запусками: тогда память не подходит и открывается список.
  const incident = shift ? INCIDENTS[shift.id] : undefined
  const place = !shift || !incident ? 'list' : `${shift.id} ${!shift.taken ? 'call' : shift.read ? 'debrief' : 'work'}`
  useEffect(() => {
    document.documentElement.scrollTop = 0
  }, [place])

  return (
    <>
      <h1 className="sr-only">Дежурство</h1>
      {!shift || !incident ? <ShiftList /> : shift.taken ? <ShiftView key={shift.id} incident={incident} shift={shift} /> : <Call key={shift.id} incident={incident} shift={shift} />}
    </>
  )
}
