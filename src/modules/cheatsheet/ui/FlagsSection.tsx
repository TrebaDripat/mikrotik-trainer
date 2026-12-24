import { cx } from '@/shared/cx'
import { Panel } from '@/shared/ui'
import { FLAGS, ROUTE_FLAGS } from '../data/flags'
import { Rich } from './Rich'
import { WbSample } from './WbPicture'

const head = 'px-4 py-2.5 text-left text-sm font-medium text-ink-2'
const cell = 'border-t border-line px-4 py-2.5 align-top'

const Flag = ({ children }: { children: string }) => <span className="font-wb text-[17px] font-bold">{children}</span>

/** «Флаги в списках» и «Где потренироваться по-настоящему». */
export function FlagsSection() {
  return (
    <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <section aria-labelledby="cheatsheet-flags">
        <h2 id="cheatsheet-flags" className="mb-3 text-xl font-semibold">
          Флаги в списках
        </h2>
        <Panel>
          <table className="w-full text-[15px] leading-snug">
            <thead>
              <tr>
                <th scope="col" className={head}>
                  Буква
                </th>
                <th scope="col" className={cx(head, 'max-sm:hidden')}>
                  Как видно
                </th>
                <th scope="col" className={head}>
                  Что значит
                </th>
              </tr>
            </thead>
            <tbody>
              {FLAGS.map((flag) => (
                <tr key={flag.letter}>
                  <th scope="row" className={cx(cell, 'text-left font-normal whitespace-nowrap')}>
                    <Flag>{flag.letter}</Flag> <span className="text-ink-2">{flag.word}</span>
                  </th>
                  <td className={cx(cell, 'max-sm:hidden')}>
                    <WbSample row={flag.sample} />
                  </td>
                  <td className={cell}>
                    <Rich text={flag.text} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </section>

      <div className="space-y-8">
        <section aria-labelledby="cheatsheet-route-flags">
          <h2 id="cheatsheet-route-flags" className="mb-3 text-xl font-semibold">
            Флаги маршрутов
          </h2>
          <Panel>
            <table className="w-full text-[15px] leading-snug">
              <thead>
                <tr>
                  <th scope="col" className={head}>
                    v6
                  </th>
                  <th scope="col" className={head}>
                    v7
                  </th>
                  <th scope="col" className={head}>
                    Что за маршрут
                  </th>
                </tr>
              </thead>
              <tbody>
                {ROUTE_FLAGS.map((row) => (
                  <tr key={row.v6}>
                    <td className={cell}>
                      <Flag>{row.v6}</Flag>
                    </td>
                    <td className={cell}>
                      <Flag>{row.v7}</Flag>
                    </td>
                    <td className={cell}>
                      <Rich text={row.text} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <p className="mt-2.5 text-[15px] text-ink-2">В v7 большие буквы говорят, что с маршрутом сейчас, а маленькая — откуда он взялся: c от connect, s от static, d от dhcp.</p>
        </section>

        <section aria-labelledby="cheatsheet-practice" className="space-y-3 text-[15px] leading-relaxed">
          <h2 id="cheatsheet-practice" className="text-xl font-semibold">
            Где потренироваться по-настоящему
          </h2>
          <p>
            <b className="font-semibold">Роутер без роутера.</b> CHR — это настоящий RouterOS в виртуальной машине. Бесплатная лицензия не кончается, отдаёт до 1 Мбит/с на интерфейс: для учёбы хватает. Wi-Fi в ней нет. Скачать:{' '}
            <span className="font-medium select-all">mikrotik.com/download</span>, раздел Cloud Hosted Router.
          </p>
          <p>
            <b className="font-semibold">WinBox.</b> Бери только с сайта производителя: <span className="font-medium select-all">mikrotik.com/winbox</span>. В него вводят пароль от роутера, поэтому случайная копия не годится.
          </p>
          <p className="text-sm text-ink-2">
            Внешние адреса в тренажёре, 203.0.113.x и 198.51.100.x, взяты из диапазонов для документации. В настоящем интернете по ним никто не отвечает.
          </p>
        </section>
      </div>
    </div>
  )
}
