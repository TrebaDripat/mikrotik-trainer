import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { flip, has, RIGHTS, WHOS } from '@/modules/devops/demos/chmod-switch/logic'
import { Button, Panel, Rich, Segmented } from '@/shared/ui'
import { byLetters, digits, inWords, letters, readMode, warning } from '../logic/rights'
import { patchNotes, useNotes } from '../store'
import { CommandLine } from './CommandLine'

const READY = [0o644, 0o755, 0o640, 0o600]
const FOLDER_WORD = { r: 'видеть список', w: 'создавать, удалять', x: 'входить' }

/** Поле, которое можно и читать, и править: пока печатают, показывает набранное, потом снова ответ считалки. */
function Field({ label, value, hint, width }: { label: string; value: string; hint: string; width: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const wrong = draft !== null && draft.trim() !== '' && readMode(draft) === null
  return (
    <label className="block">
      <span className="text-[15px] text-ink-2">{label}</span>
      <input
        value={draft ?? value}
        onChange={(event) => {
          setDraft(event.target.value)
          const mode = readMode(event.target.value)
          if (mode !== null) patchNotes({ mode })
        }}
        onFocus={(event) => event.target.select()}
        onBlur={() => setDraft(null)}
        aria-invalid={wrong}
        spellCheck={false}
        autoComplete="off"
        className={`mt-0.5 block h-10 rounded-lg border border-line bg-paper px-3 font-mono text-[16px] hover:border-ink-3 aria-invalid:border-bad ${width}`}
      />
      {wrong && <span className="text-sm text-bad">{hint}</span>}
    </label>
  )
}

/** Права: галочки, цифры, буквы и команда говорят одно и то же, менять можно с любой стороны. */
export function RightsCalc() {
  const mode = useNotes((s) => s.mode)
  const folder = useNotes((s) => s.folder)
  const target = folder ? '«папка=/srv/shop»' : '«файл=/etc/shop/app.env»'
  const careful = warning(mode, folder)
  return (
    <Panel aria-labelledby="calc-rights" className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="calc-rights" className="text-xl font-semibold">
          Права
        </h2>
        <Segmented label="Права на что" options={[{ value: 'file', label: 'Файл' }, { value: 'folder', label: 'Папка' }]} value={folder ? 'folder' : 'file'} onChange={(value) => patchNotes({ folder: value === 'folder' })} />
      </div>
      <table className="mt-3 w-full text-[15px]">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Кому</span>
            </th>
            {RIGHTS.map(({ id, word, value }) => (
              <th key={id} scope="col" className="px-1 pb-1 align-bottom leading-tight font-medium">
                <span className="font-mono">
                  {id} = {value}
                </span>
                <span className="block text-sm font-normal text-ink-2">{folder ? FOLDER_WORD[id] : word}</span>
              </th>
            ))}
            <th scope="col" className="pb-1 align-bottom font-medium">
              Сумма
            </th>
          </tr>
        </thead>
        <tbody>
          {WHOS.map(({ id: who, title }, row) => (
            <tr key={who} className="border-t border-line">
              <th scope="row" className="py-1 text-left font-semibold">
                {title}
              </th>
              {RIGHTS.map(({ id: right, word }) => (
                <td key={right} className="text-center">
                  <label className="mx-auto grid size-10 cursor-pointer place-items-center rounded-lg hover:bg-sunken">
                    <input type="checkbox" className="size-5 cursor-pointer accent-ink" aria-label={`${title}: ${folder ? FOLDER_WORD[right] : word}`} checked={has(mode, who, right)} onChange={() => patchNotes({ mode: flip(mode, who, right) })} />
                  </label>
                </td>
              ))}
              <td className="text-center font-mono text-[17px] font-semibold">{digits(mode)[row]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex flex-wrap items-start gap-x-4 gap-y-2">
        <Field label="Цифрами" value={digits(mode)} hint="Три цифры от 0 до 7" width="w-24" />
        <Field label="Буквами, как в ls -l" value={letters(mode)} hint="Девять знаков: rw-r--r--" width="w-40" />
        <div>
          <span className="text-[15px] text-ink-2">Частые</span>
          <div className="mt-0.5 flex gap-1.5">
            {READY.map((ready) => (
              <Button key={ready} look={ready === mode ? 'primary' : 'secondary'} aria-pressed={ready === mode} onClick={() => patchNotes({ mode: ready })} className="px-2.5! font-mono">
                {digits(ready)}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <p role="status" className="mt-3 text-[16px] leading-relaxed">
        {inWords(mode, folder).join('. ')}.
      </p>
      {careful && (
        <p className="mt-1.5 flex gap-2 text-[15px] leading-relaxed text-ink-2">
          <TriangleAlert aria-hidden className="mt-1 size-4 shrink-0 text-bad" />
          <span>
            <Rich text={careful} />
          </span>
        </p>
      )}
      <div className="mt-3 space-y-1.5">
        <CommandLine run={`chmod ${digits(mode)} ${target}`} />
        <CommandLine run={`chmod ${byLetters(mode)} ${target}`} />
      </div>
    </Panel>
  )
}
