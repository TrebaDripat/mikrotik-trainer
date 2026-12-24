import { useState } from 'react'
import { motion } from 'framer-motion'
import { Archive, FolderOpen, Package, Pencil, RotateCcw, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich, Segmented } from '@/shared/ui'
import { add, commit, edit, FILES, restore, restoreStaged, START, statusLines, textAt, type FileId, type Place, type Shop } from './logic'

const PLACES: readonly { id: Place; title: string; hint: string; Icon: LucideIcon }[] = [
  { id: 'work', title: 'Папка', hint: 'что правишь', Icon: FolderOpen },
  { id: 'index', title: 'Индекс', hint: 'полка', Icon: Package },
  { id: 'head', title: 'История', hint: 'последний коммит', Icon: Archive },
]
const ORDER: readonly Place[] = ['work', 'index', 'head']

/** Файл в одном из трёх мест. Жирная рамка: дальше эта версия ещё не уехала. */
function Chip({ shop, file, place }: { shop: Shop; file: FileId; place: Place }) {
  const version = shop.files[file][place]
  if (version === null) return <span className="grid h-10 place-items-center rounded-lg border border-dashed border-steel text-[14px] text-ink-3">нет</span>
  const next = ORDER[ORDER.indexOf(place) + 1]
  const waiting = next !== undefined && shop.files[file][next] !== version
  const { moved } = shop
  const arrived = moved?.to === place && moved.files.includes(file)
  const from = arrived && moved.from ? (ORDER.indexOf(moved.from) - ORDER.indexOf(place)) * 100 : 0
  return (
    <motion.span
      key={`${version} ${arrived} ${shop.commits.length}`}
      initial={arrived ? { x: `${from}%`, scale: from === 0 ? 0.85 : 1, zIndex: 1 } : false}
      animate={{ x: 0, scale: 1, zIndex: 0 }}
      transition={{ duration: 0.38, ease: 'easeOut' }}
      className={cx('relative grid h-10 place-items-center rounded-lg border-2 px-0.5 font-mono text-[13px] font-semibold whitespace-nowrap sm:text-[14px]', waiting ? 'border-ink bg-paper' : 'border-line bg-sunken text-ink-2')}
    >
      {textAt(file, version)}
    </motion.span>
  )
}

/** Папка, индекс и история: команды двигают версии файла, рядом тот же ответ git status -s. */
export default function ThreePlaces() {
  const [shop, setShop] = useState<Shop>(START)
  const [file, setFile] = useState<FileId>('app.py')
  const lines = statusLines(shop)
  const command = 'min-h-10 px-3 font-mono text-[14px]'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented label="Файл" options={FILES.map((id) => ({ value: id, label: <span className="font-mono text-[14px]">{id}</span> }))} value={file} onChange={setFile} />
        <Button className="px-3" onClick={() => setShop(edit(shop, file))}>
          <Pencil aria-hidden className="size-4" />
          Поправить файл
        </Button>
        <Button look="ghost" className="px-3" onClick={() => setShop(START)} disabled={shop === START}>
          <RotateCcw aria-hidden className="size-4" />
          Сначала
        </Button>
      </div>

      <div className="grid gap-x-6 gap-y-4 min-[720px]:grid-cols-[minmax(0,1fr)_minmax(0,290px)]">
        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-3 gap-x-2 gap-y-1.5 sm:gap-x-4">
            {PLACES.map(({ id, title, hint, Icon }) => (
              <div key={id} className="border-b-2 border-ink pb-1.5 text-center leading-tight">
                <p className="flex items-center justify-center gap-1.5 text-[15px] font-semibold">
                  <Icon aria-hidden className="size-4.5 text-ink-2 max-sm:hidden" />
                  {title}
                </p>
                <p className="text-[13px] text-ink-2 sm:text-[14px]">{hint}</p>
              </div>
            ))}
            {FILES.map((id) => (
              <div key={id} className="contents">
                <p className={cx('col-span-3 mt-1 font-mono text-[14px]', id === file ? 'font-semibold' : 'text-ink-2')}>{id}</p>
                {ORDER.map((place) => (
                  <div key={place} aria-label={`${id}, ${PLACES.find((item) => item.id === place)!.title.toLowerCase()}`} role="group" className="min-w-0">
                    <Chip shop={shop} file={id} place={place} />
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button look="primary" className={command} onClick={() => setShop(add(shop, file))}>
              git add {file}
            </Button>
            <Button look="primary" className={command} onClick={() => setShop(commit(shop))}>
              git commit
            </Button>
            <Button className={command} onClick={() => setShop(restoreStaged(shop, file))}>
              git restore --staged {file}
            </Button>
            <Button className={command} onClick={() => setShop(restore(shop, file))}>
              git restore {file}
            </Button>
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="min-h-[124px] rounded-lg bg-ink px-4 py-3 font-mono text-[14px] leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-white">
            {shop.out.length > 0 && (
              <>
                <p>
                  <span className="text-steel">$</span> {shop.line}
                </p>
                {shop.out.map((line) => (
                  <p key={line} className="text-steel">
                    {line}
                  </p>
                ))}
              </>
            )}
            <p>
              <span className="text-steel">$</span> git status -s
            </p>
            {lines.map(({ file: id, xy }) => (
              <p key={id}>
                {/* Цвета те же, что у настоящего git: на полке зелёное, в папке красное. */}
                <b className={cx('font-semibold', xy === '??' ? 'text-[#ff9d94]' : 'text-[#74d79f]')}>{xy[0]}</b>
                <b className="font-semibold text-[#ff9d94]">{xy[1]}</b> {id}
              </p>
            ))}
            {lines.length === 0 && <p className="font-sans text-[14px] text-steel">Ответ пустой: всё записано.</p>}
          </div>
          <div>
            <p className="text-[15px] font-semibold">Снимки в истории</p>
            <ol className="mt-1 space-y-0.5 text-[14px]">
              {shop.commits.slice(-3).map(({ id, files }) => (
                <motion.li key={id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }} className="flex gap-3">
                  <span className="font-mono text-ink-2">{id}</span>
                  <span className="font-mono">
                    {FILES.flatMap((name) => (files[name] === undefined ? [] : [textAt(name, files[name])])).join(', ')}
                  </span>
                </motion.li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <p role="status" className="min-h-[4.8em] max-w-[72ch] text-[16px] sm:min-h-[3.2em]">
        <Rich text={shop.told} />
      </p>
    </div>
  )
}
