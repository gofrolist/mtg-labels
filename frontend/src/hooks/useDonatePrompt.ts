import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { loadOptionalChunk } from '../utils/chunkReload'
import { track, type DonateMethod } from '../utils/analytics'
import { STORAGE_PREFIX } from '../utils/localStorage'

type DonateModalComponent = ComponentType<{
  onClose: () => void
  onDonate: (method: DonateMethod) => void
}>

const loadDonateModal = () =>
  loadOptionalChunk(() => import('../components/DonateModal')).then(
    m => m.DonateModal,
    () => null // gone or offline: do without the modal
  )

// When the PDF was made, while the modal is owed to the user.
const PENDING_KEY = `${STORAGE_PREFIX}donate-pending`
/** Coming back later than this is a new visit, not the way back from the PDF. */
const PENDING_FOR_MS = 30 * 60_000

function isPending(): boolean {
  try {
    return Date.now() - Number(sessionStorage.getItem(PENDING_KEY) ?? 0) < PENDING_FOR_MS
  } catch {
    return false
  }
}

function setPending(pending: boolean): void {
  try {
    if (pending) sessionStorage.setItem(PENDING_KEY, String(Date.now()))
    else sessionStorage.removeItem(PENDING_KEY)
  } catch {
    // Storage is off: the modal just won't survive a reload.
  }
}

/**
 * The donate modal shown after a PDF is made. Phones may open the PDF in place of
 * this page, so the modal has to be drawn before that, and if the browser reloads the
 * page on the way back, it is shown again until it is closed or used to donate.
 *
 * Not `React.lazy`: React holds back content that replaces a Suspense fallback for
 * 300 ms, even when the chunk is already loaded, so the PDF would open first.
 */
export function useDonatePrompt() {
  const [DonateModal, setDonateModal] = useState<DonateModalComponent | null>(null)

  useEffect(() => {
    if (!isPending()) return
    // A component is a function: wrap it, or React would call it as an updater.
    void loadDonateModal().then(component => setDonateModal(() => component))
  }, [])

  /** Start loading the modal; the returned function shows it. */
  const prepare = useCallback(() => {
    const loaded = loadDonateModal()
    return async () => {
      setPending(true)
      const component = await loaded
      if (component) track('donate_prompt_shown', {})
      setDonateModal(() => component)
    }
  }, [])

  const close = useCallback(() => {
    setPending(false)
    setDonateModal(null)
  }, [])

  /** Don't ask again, but leave the modal open: closing it could cancel the form's submit. */
  const donated = useCallback((method: DonateMethod) => {
    track('donate_clicked', { method })
    setPending(false)
  }, [])

  return { DonateModal, prepare, close, donated }
}
