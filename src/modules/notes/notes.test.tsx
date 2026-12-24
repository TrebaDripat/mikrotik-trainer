import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotesSection } from '@/shared/devops/works'
import { useApp } from '@/store'
import NotesModule from './index'
import { useNotes } from './store'

/** user-event подменяет буфер своим: из него и читаем, что скопировано. */
const start = (section: NotesSection = 'commands') => {
  useApp.setState({ notes: section })
  const user = userEvent.setup()
  const view = render(<NotesModule />)
  return { user, view }
}
const clipboard = () => navigator.clipboard.readText()
const search = () => screen.getByRole('searchbox')

beforeEach(() => {
  localStorage.clear()
  location.hash = '#/notes'
  useApp.setState(useApp.getInitialState(), true)
  useNotes.setState(useNotes.getInitialState(), true)
})

describe('команды', () => {
  it('поиск сразу открывает лучшее, Enter копирует его строку', async () => {
    const { user } = start()
    await user.type(search(), 'порт занят')
    expect(screen.getByRole('radio', { name: /Кто слушает порт/ })).toBeChecked()
    expect(screen.getByRole('heading', { name: 'Кто слушает порт' })).toBeInTheDocument()
    await user.type(search(), '{Enter}')
    expect(await clipboard()).toBe('sudo ss -tlnp')
    expect(screen.getAllByRole('button', { name: 'Скопировано' })).toHaveLength(2)
    expect(screen.getByText('Скопировано: sudo ss -tlnp')).toHaveAttribute('role', 'status')
  })

  it('своё имя вписывают один раз: оно попадает в буфер и в соседние строки', async () => {
    const { user } = start()
    await user.type(search(), 'почему служба не стартует')
    await user.type(screen.getByRole('textbox', { name: 'Впиши своё: служба' }), 'nginx')
    await user.click(screen.getByRole('button', { name: 'Скопировать' }))
    expect(await clipboard()).toBe('journalctl -u nginx -n 50 --no-pager')
    await user.clear(search())
    await user.type(search(), 'жива ли служба')
    expect(screen.getByRole('radio', { name: /systemctl status nginx/ })).toBeChecked()
  })

  it('«В терминал» отдаёт строку учебному серверу и переводит туда', async () => {
    const { user } = start()
    await user.type(search(), 'сколько места')
    await user.click(screen.getByRole('button', { name: 'В терминал' }))
    expect(useApp.getState().pendingCommand).toBe('df -h')
    expect(location.hash).toBe('#/terminal')
  })

  it('чужим программам в терминале магазина делать нечего', async () => {
    const { user } = start()
    await user.type(search(), 'откат')
    expect(screen.getByRole('heading', { name: 'Откатить выкатку' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'В терминал' })).not.toBeInTheDocument()
  })

  it('фильтр не прячет находку молча, а пустой поиск подсказывает, как спросить', async () => {
    const { user } = start()
    await user.click(screen.getByRole('radio', { name: 'Terraform' }))
    await user.type(search(), 'кто слушает порт')
    await user.click(screen.getByRole('button', { name: 'Искать везде' }))
    expect(screen.getByRole('heading', { name: 'Кто слушает порт' })).toBeInTheDocument()
    await user.clear(search())
    await user.type(search(), 'кофеварка')
    await user.click(screen.getByRole('button', { name: 'Очистить поиск' }))
    expect(screen.getAllByRole('radio', { name: /./ }).length).toBeGreaterThan(70)
  })

  it('буфер закрыт, как во встроенном браузере: копирует по-старому и оставляет курсор в поиске', async () => {
    const { user } = start()
    await user.type(search(), 'сколько места')
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('NotAllowedError'))
    let taken = ''
    document.execCommand = () => {
      taken = (document.activeElement as HTMLTextAreaElement).value
      return true
    }
    await user.type(search(), '{Enter}')
    expect(await screen.findAllByRole('button', { name: 'Скопировано' })).toHaveLength(2)
    expect(taken).toBe('df -h')
    expect(search()).toHaveFocus()
    Reflect.deleteProperty(document, 'execCommand')
  })

  it('не вышло никак: говорит об этом и даёт выделить строку целиком', async () => {
    const { user } = start()
    await user.type(search(), 'жива ли служба')
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('NotAllowedError'))
    await user.click(screen.getByRole('button', { name: 'Скопировать' }))
    expect(await screen.findByText(/Выдели строку мышкой/)).toBeInTheDocument()
    expect(screen.getByText('systemctl status shop-api', { selector: '.select-all' })).toBeInTheDocument()
  })
})

describe('что значит эта ошибка', () => {
  it('вставленная строка журнала сразу открывает ответ, а поломку можно взять в работу', async () => {
    const { user } = start('symptoms')
    await user.click(screen.getByRole('textbox', { name: 'Вставь ошибку или опиши словами' }))
    await user.paste('2026/12/24 10:15:02 [error] 1187#1187: *4210 connect() failed (111: Connection refused) while connecting to upstream, client: 203.0.113.25')
    expect(screen.getByRole('radio', { name: /502 Bad Gateway/ })).toBeChecked()
    expect(screen.getByRole('heading', { name: 'nginx не дождался программы' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Починить самому: «502 вместо каталога»/ }))
    expect(useApp.getState().pendingDevWork).toBe('bad-gateway')
    expect(location.hash).toBe('#/terminal')
  })

  it('незнакомую ошибку не выдумывает', async () => {
    const { user } = start('symptoms')
    await user.type(screen.getByRole('textbox', { name: /Вставь ошибку/ }), 'зелёные человечки')
    expect(screen.getByText('Такой ошибки здесь нет')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /502/ })).not.toBeInTheDocument()
  })
})

describe('похожее и разное', () => {
  it('по щелчку показывает разницу и на чём путаются', async () => {
    const { user } = start('pairs')
    await user.click(screen.getByRole('radio', { name: 'reset и revert' }))
    expect(screen.getByText(/убирает коммит из истории/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'На чём путаются' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Отменить и вернуть/ })).toHaveAttribute('href', '#/devops/git-undo')
  })
})

describe('считалки', () => {
  const rights = () => within(screen.getByRole('region', { name: 'Права' }))
  const cron = () => within(screen.getByRole('region', { name: 'Расписание cron' }))

  it('галочка, цифры, буквы и команда меняются вместе', async () => {
    const { user } = start('tables')
    expect(rights().getByRole('textbox', { name: 'Цифрами' })).toHaveValue('640')
    await user.click(rights().getByRole('checkbox', { name: 'Остальные: читать' }))
    expect(rights().getByRole('textbox', { name: 'Цифрами' })).toHaveValue('644')
    expect(rights().getByRole('textbox', { name: /Буквами/ })).toHaveValue('rw-r--r--')
    const letters = rights().getByRole('textbox', { name: /Буквами/ })
    await user.clear(letters)
    await user.paste('-rwxr-x--- 1 root shop 89 Feb 10 10:15 deploy.sh')
    expect(rights().getByRole('checkbox', { name: 'Группа: запускать' })).toBeChecked()
    await user.click(rights().getAllByRole('button', { name: /^Скопировать: chmod/ })[0]!)
    expect(await clipboard()).toBe('chmod 750 /etc/shop/app.env')
  })

  it('cron говорит словами, предупреждает и берёт строку целиком', async () => {
    const { user } = start('tables')
    expect(cron().getByText('Каждый день в 03:00')).toBeInTheDocument()
    expect(cron().getAllByRole('listitem')).toHaveLength(5)
    const minute = cron().getByRole('textbox', { name: 'минута' })
    await user.clear(minute)
    await user.type(minute, '*')
    expect(cron().getByText(/60 запусков за час/)).toBeInTheDocument()
    await user.click(minute)
    await user.paste('30 9 * * 1-5 /opt/shop/report.sh')
    expect(cron().getByText('По будням в 09:30')).toBeInTheDocument()
    await user.clear(minute)
    await user.type(minute, '75')
    expect(cron().getByText(/Поле «минута» cron не примет/)).toBeInTheDocument()
  })
})

describe('чек-листы и словарь', () => {
  it('отметки переживают уход в другой раздел, список уносят в задачу вместе с ними', async () => {
    const { user, view } = start('checklists')
    await user.click(screen.getByRole('radio', { name: 'Секрет утёк' }))
    await user.click(screen.getAllByRole('checkbox')[0]!)
    view.unmount()
    render(<NotesModule />)
    expect(screen.getByText('Сделано: 1 из 9')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Скопировать списком' }))
    expect(await clipboard()).toMatch(/^Секрет утёк\n- \[x\] Отзови ключ.*\n- \[ \] Разложи/)
    await user.click(screen.getByRole('button', { name: 'Снять отметки' }))
    expect(screen.getByText('Сделано: 0 из 9')).toBeInTheDocument()
  })

  it('словарь находит слово по-английски и ведёт в урок', async () => {
    const { user } = start('glossary')
    await user.type(search(), 'rollback')
    expect(await screen.findByText('Нашлось: 1')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Откат и база/ })).toHaveAttribute('href', '#/devops/rollback-db')
  })
})
