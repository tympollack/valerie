import { useEffect, useRef } from "react"

export function useUserNavPopoverFocus(isOpen: boolean) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverElementRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (!isOpen) {
      const activeElement = document.activeElement
      const focusWasInside =
        activeElement instanceof Node &&
        Boolean(popoverElementRef.current?.contains(activeElement))
      if (
        wasOpenRef.current &&
        (focusWasInside || activeElement === document.body)
      ) {
        triggerRef.current?.focus()
      }
      popoverElementRef.current = null
      wasOpenRef.current = false
      return
    }

    wasOpenRef.current = true
    const frame = window.requestAnimationFrame(() => {
      const popover = document.querySelector<HTMLElement>(
        '[data-testid="usernav-popover"]'
      )
      popoverElementRef.current = popover
      const firstFocusable = popover?.querySelector<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
      firstFocusable?.focus()
    })

    return () => window.cancelAnimationFrame(frame)
  }, [isOpen])

  return triggerRef
}
