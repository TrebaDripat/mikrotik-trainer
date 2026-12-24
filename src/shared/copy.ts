/** Встроенный браузер внутри программы закрывает navigator.clipboard, но выделенный текст копировать разрешает. */
function copyOldWay(text: string): boolean {
  const before = document.activeElement
  const area = document.createElement('textarea')
  area.value = text
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
  document.body.append(area)
  area.focus({ preventScroll: true })
  area.select()
  const ok = document.execCommand?.('copy') ?? false
  area.remove()
  if (before instanceof HTMLElement) before.focus({ preventScroll: true })
  return ok
}

/** Скопировать строку. false - браузер не дал: текст можно выделить мышкой. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return copyOldWay(text)
  }
}
