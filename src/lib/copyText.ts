/**
 * Copies text, also on a node's page opened over plain HTTP on a LAN address,
 * where the clipboard API does not exist. Throws when nothing was copied.
 */
export async function copyText(text: string) {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // Permission refused: the older way below may still work.
    }
  }
  const active = document.activeElement
  const input = document.createElement('textarea')
  input.value = text
  input.readOnly = true
  input.className = 'copy-text-source'
  document.body.append(input)
  input.select()
  const copied = document.execCommand('copy')
  input.remove()
  if (active instanceof HTMLElement) active.focus({ preventScroll: true })
  if (!copied) throw new Error('Copy failed')
}
