import { useState } from 'react'

/**
 * Open/closed state for a collapsible panel whose (lazy-loaded) contents mount
 * on first open and then stay mounted, so closing it can animate and reopening
 * keeps its local state.
 */
export function useLazyPanel() {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  if (open && !mounted) setMounted(true)
  const toggle = () => setOpen(o => !o)
  return { open, mounted, toggle }
}
