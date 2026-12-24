/** Поле, каким оно выглядит в WinBox: подпись справа, белая ячейка. Только для чтения. */
export function WbField({ label, value }: { label: string; value: string }) {
  return (
    <p className="mt-1 inline-flex items-center gap-2 border border-ink-3 bg-wb-face px-3 py-2 font-wb text-[13px] text-black">
      {label}:
      <span className="min-w-40 border border-[#7a7a7a] bg-white px-1.5 py-0.5 shadow-[inset_1px_1px_0_#c8c8c8] select-all">{value}</span>
    </p>
  )
}
