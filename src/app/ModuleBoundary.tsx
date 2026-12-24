import { Component, type ReactNode } from 'react'
import { Button } from '@/shared/ui'

/** Кусок раздела не скачался. React.lazy помнит такую неудачу до конца, поэтому поможет только обновление страницы. */
const isLoadError = (error: unknown) => error instanceof Error && /dynamically imported module|module script|preload/i.test(error.message)

/** Упал один раздел - остальные живы: вкладки в шапке продолжают работать. Подробности ошибки React пишет в консоль. */
export class ModuleBoundary extends Component<{ children: ReactNode }, { failed: boolean; error: unknown }> {
  state = { failed: false, error: null }

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, error }
  }

  retry = () => {
    if (isLoadError(this.state.error)) location.reload()
    else this.setState({ failed: false, error: null })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="mx-auto max-w-[60ch] px-6 py-12">
        <h2 className="text-xl font-semibold">Раздел не открылся</h2>
        <p className="mt-2 text-[17px]">Сломался только он: остальные вкладки работают, настройки роутера и пройденные квесты на месте.</p>
        <Button look="primary" className="mt-5" onClick={this.retry}>
          Попробовать снова
        </Button>
      </div>
    )
  }
}
