import { runningVersion } from '@/core/router/firmware'
import { cx } from '@/shared/cx'
import { PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, dropConnection } from '../engine/actions'
import { Glyph, Icon } from './icons'
import { FOCUS, tells, WbButton } from './kit'
import { BAR, MENU_LINE, ROUTER } from './texts'

const tellUser = (text: string) => useApp.getState().setMessage({ kind: 'info', text })

/** Верх WinBox: заголовок Windows, строка меню и панель инструментов. */
export function TopBar() {
  const version = useApp((s) => s.version)
  const identity = useApp((s) => s.config.identity)
  const canUndo = useApp((s) => s.past.length > 0)
  const canRedo = useApp((s) => s.future.length > 0)
  const safe = useApp((s) => s.safeModeBackup !== null)
  const ros = useApp((s) => runningVersion(s.config.firmware, s.version))
  // Вошёл тот, кому ещё можно: выключили admin - в заголовке уже свой пользователь.
  const user = useApp((s) => s.config.users.find((item) => !item.disabled && item.group === 'full')?.name ?? 'admin')
  const { board } = ROUTER[version]
  return (
    <div className="shrink-0 select-none">
      <div className="flex h-7 items-center gap-1.5 bg-white pl-2">
        <Icon name="newwinbox" />
        <p className="min-w-0 flex-1 truncate">{`${user}@${PLAN.lanGateway} (${identity}) - WinBox (64bit) v${ros} on ${board}`}</p>
        <WindowsControls />
      </div>
      <div className="flex h-5 items-center bg-white px-1">
        {MENU_LINE.map(({ label, text }) => (
          <button key={label} type="button" onClick={() => tellUser(text)} className={cx('h-5 px-2 hover:bg-[#d7e6f5]', FOCUS)} {...tells({ kind: 'button', label, hint: text })}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex h-8 items-center gap-1 border-t border-b border-t-[#e3e3e3] border-b-[#a3a3a3] px-1.5">
        <WbButton target="bar:undo" glyph="undo" label="Undo" hint={BAR.undo} off={!canUndo} />
        <WbButton target="bar:redo" glyph="redo" label="Redo" hint={BAR.redo} off={!canRedo} />
        <WbButton target="bar:safe" label="Safe Mode" hint={BAR.safe} pressed={safe} className="ml-1" />
        {safe && (
          <button
            type="button"
            data-wb="bar:drop"
            onClick={() => {
              dropConnection()
              tellUser(BAR.dropped)
            }}
            className="h-6 rounded-sm border border-bad bg-paper px-2 font-sans text-[13px] whitespace-nowrap text-bad hover:bg-bad-soft"
            {...tells({ kind: 'button', label: 'Оборвать связь', hint: BAR.drop })}
          >
            Оборвать связь
          </button>
        )}
        <span className="ml-2">Session:</span>
        <span className="h-[21px] w-32 min-w-16 shrink truncate border border-[#a8a8a8] bg-[#e6e6e6] px-1 leading-[19px]">{PLAN.lanGateway}</span>
        <VersionSwitch />
        <span className="ml-auto h-3 w-14 shrink-0 border border-[#8a8a8a] bg-white p-px" title="Обмен с роутером">
          <span className="block h-full w-1/4 bg-[#2fae3c]" />
        </span>
        <span title="Соединение зашифровано" className="shrink-0">
          <Glyph name="lock" />
        </span>
      </div>
    </div>
  )
}

/** Кнопки окна Windows: просто картинка, окно тренажёра они не закрывают. */
const WindowsControls = () => (
  <svg viewBox="0 0 138 28" aria-hidden="true" className="h-7 w-[138px] shrink-0" fill="none" stroke="#222">
    <path d="M18 14.5h10M64.5 9.5h9v9h-9zM110 9l10 10M120 9l-10 10" />
  </svg>
)

/** Переключатель версии: добавка тренажёра, поэтому он в шрифте приложения и с жёлтой лентой. */
function VersionSwitch() {
  const version = useApp((s) => s.version)
  return (
    <button
      type="button"
      role="switch"
      aria-checked={version === 'v7'}
      aria-label={`Версия роутера: сейчас RouterOS ${version}. Переключить на ${version === 'v6' ? 'v7' : 'v6'}`}
      data-wb="bar:version"
      onClick={() => clickTarget('bar:version')}
      className="ml-3 flex h-[26px] shrink-0 items-stretch gap-0.5 rounded-sm border border-ink bg-paper p-0.5 font-sans text-[13px] text-ink-2"
      {...tells({ kind: 'button', label: 'RouterOS v6 / v7', hint: BAR.version })}
    >
      {(['v6', 'v7'] as const).map((id) => (
        <span key={id} className={cx('flex items-center rounded-[1px] px-2 whitespace-nowrap', id === version && 'bg-tape font-semibold text-ink')}>
          {ROUTER[id].switchLabel}
        </span>
      ))}
    </button>
  )
}
