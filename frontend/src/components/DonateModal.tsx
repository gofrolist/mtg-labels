// Inlined, not fetched: on iOS the PDF opens in place of this page as soon as the
// modal shows, which cancels image requests and leaves them broken on the way back.
import { GAME } from '@game'
import paypalDonate from '../assets/donate/paypal-donate.gif?inline'
import venmoQr from '../assets/donate/venmo-qr.webp?inline'
import { useModalDialog } from '../hooks/useModalDialog'
import type { DonateMethod } from '../utils/analytics'
import { CloseIconButton, MODAL_PANEL_CLASS, ModalFrame } from './Modal/ModalFrame'

interface DonateModalProps {
  onClose: () => void
  /** The user left for Venmo or PayPal. */
  onDonate: (method: DonateMethod) => void
}

export function DonateModal({ onClose, onDonate }: DonateModalProps) {
  const { dialogRef, initialFocusRef } = useModalDialog<HTMLButtonElement>(onClose)

  return (
    <ModalFrame
      dialogRef={dialogRef}
      onClose={onClose}
      labelledBy="donate-modal-title"
      panelClassName={MODAL_PANEL_CLASS}
    >
      <div className="flex justify-between items-center mb-3">
        <h3 id="donate-modal-title" className="modal-title">
          Thank You!
        </h3>
        <CloseIconButton onClick={onClose} buttonRef={initialFocusRef} />
      </div>
      <p className="text-center text-mtg-text mb-4 leading-relaxed">
        Your PDF has been generated! If you find this tool useful, consider supporting its
        development!
      </p>
      <div className="flex flex-col items-center gap-5">
        <div className="flex flex-col items-center gap-2">
          <h4 className="text-sm font-semibold text-mtg-text">Venmo</h4>
          <a
            href="https://venmo.com/code?user_id=1935186853888000274"
            target="_blank"
            rel="noopener noreferrer"
            className="block"
            onClick={() => onDonate('venmo')}
          >
            <img
              src={venmoQr}
              alt="Donate with Venmo @evasilenko"
              width={224}
              height={224}
              className="w-56 rounded"
            />
          </a>
          <span className="hint">@evasilenko</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <h4 className="text-sm font-semibold text-mtg-text">PayPal</h4>
          <form
            action="https://www.paypal.com/donate"
            method="post"
            target="_top"
            onSubmit={() => onDonate('paypal')}
          >
            <input type="hidden" name="business" value="3ABRQKUCLUGXN" />
            <input type="hidden" name="no_recurring" value="0" />
            <input type="hidden" name="item_name" value={GAME.donationItem} />
            <input type="hidden" name="currency_code" value="USD" />
            <button type="submit" className="border-0 bg-transparent p-0 cursor-pointer">
              <img
                src={paypalDonate}
                alt="Donate with PayPal"
                width={92}
                height={26}
                title="PayPal - The safer, easier way to pay online!"
              />
            </button>
          </form>
        </div>
      </div>
    </ModalFrame>
  )
}
