import { useEffect } from 'react'

const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]'

/**
 * Keyboard focus for dialogs and sheets: moves in when it opens, stays in while
 * it's modal (trap), and goes back to where it was when it closes. When that
 * was a menu item that's gone, it goes to the ⋯ button.
 */
export function useDialogFocus(ref, open, { trap = true, initial = null } = {}) {
  useEffect(() => {
    const box = ref.current
    if (!open || !box) return undefined
    const before = document.activeElement
    const list = () => [...box.querySelectorAll(FOCUSABLE)].filter((el) => !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null)
    if (!box.contains(before)) (initial ? box.querySelector(initial) : list()[0])?.focus({ preventScroll: true })
    const onKey = (e) => {
      if (!trap || e.key !== 'Tab') return
      const els = list()
      if (!els.length) return
      const at = els.indexOf(document.activeElement)
      if (e.shiftKey ? at <= 0 : at === els.length - 1 || at === -1) {
        e.preventDefault()
        els[e.shiftKey ? els.length - 1 : 0].focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      // Closed by using something else on the page: leave the focus there.
      if (document.activeElement && document.activeElement !== document.body && !box.contains(document.activeElement)) return
      const back = before?.isConnected && before !== document.body ? before : document.querySelector('button[aria-haspopup="menu"]')
      back?.focus({ preventScroll: true })
    }
  }, [ref, open, trap, initial])
}
