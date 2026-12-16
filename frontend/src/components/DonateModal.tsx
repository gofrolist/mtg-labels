import { useModalDialog } from '../hooks/useModalDialog'
import { CloseIconButton, MODAL_PANEL_CLASS, ModalFrame } from './Modal/ModalFrame'

interface DonateModalProps {
  onClose: () => void
}

export function DonateModal({ onClose }: DonateModalProps) {
  const { dialogRef, initialFocusRef } = useModalDialog<HTMLButtonElement>(onClose)

  return (
    <ModalFrame
      dialogRef={dialogRef}
      onClose={onClose}
      labelledBy="donate-modal-title"
      panelClassName={MODAL_PANEL_CLASS}
    >
      <div className="flex justify-between items-center mb-3">
        <h3 id="donate-modal-title" className="font-bold text-lg text-mtg-text">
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
          >
            <img
              src="/venmo-qr.webp"
              alt="Donate with Venmo @evasilenko"
              width={224}
              height={224}
              className="w-56 rounded"
            />
          </a>
          <span className="text-xs text-mtg-text-muted">@evasilenko</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <h4 className="text-sm font-semibold text-mtg-text">PayPal</h4>
          <form action="https://www.paypal.com/donate" method="post" target="_top">
            <input type="hidden" name="business" value="3ABRQKUCLUGXN" />
            <input type="hidden" name="no_recurring" value="0" />
            <input type="hidden" name="item_name" value="for buying more MTG cards :)" />
            <input type="hidden" name="currency_code" value="USD" />
            <button type="submit" className="border-0 bg-transparent p-0 cursor-pointer">
              <img
                src="https://www.paypalobjects.com/en_US/i/btn/btn_donate_LG.gif"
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
