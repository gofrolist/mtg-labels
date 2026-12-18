import { useEffect, useRef, useState } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { CloseIconButton, MODAL_PANEL_CLASS, ModalFrame } from './Modal/ModalFrame'
import { submitFeedback, type FeedbackType } from '../utils/feedback'

const TYPE_OPTIONS: ReadonlyArray<{ value: FeedbackType; label: string }> = [
  { value: 'bug', label: 'Bug' },
  { value: 'idea', label: 'Idea' },
  { value: 'other', label: 'Other' },
]

const MIN_MESSAGE_LENGTH = 10
const MAX_MESSAGE_LENGTH = 4000
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FeedbackModalProps {
  onClose: () => void
}

export function FeedbackModal({ onClose }: FeedbackModalProps) {
  const { dialogRef, initialFocusRef } = useModalDialog<HTMLTextAreaElement>(onClose)
  // Mounted fresh on open and unmounted on close (see Header), so mount time IS
  // open time — capture the page the feedback is about now rather than at
  // submit time, when the location may have changed.
  const [pageUrl] = useState(() => window.location.href)

  const [type, setType] = useState<FeedbackType>('bug')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<{ message?: string; email?: string }>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(false)
  const [sent, setSent] = useState(false)

  // Submitting unmounts the form along with the focused Send button, which
  // would drop focus to <body> and let the next Tab walk the page behind the
  // dialog. Hand it to the one control the success state has.
  const sentCloseRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (sent) sentCloseRef.current?.focus()
  }, [sent])

  const validate = () => {
    const next: { message?: string; email?: string } = {}
    const trimmedMessage = message.trim()
    if (trimmedMessage.length < MIN_MESSAGE_LENGTH) {
      next.message = `Please describe it in at least ${MIN_MESSAGE_LENGTH} characters`
    } else if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
      next.message = `Please keep it under ${MAX_MESSAGE_LENGTH} characters`
    }
    const trimmedEmail = email.trim()
    if (trimmedEmail && !EMAIL_PATTERN.test(trimmedEmail)) {
      next.email = 'Please enter a valid email'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitError(false)
    if (!validate()) return
    setSubmitting(true)
    try {
      await submitFeedback({
        type,
        message: message.trim(),
        email: email.trim() || undefined,
        url: pageUrl,
      })
      setSent(true)
    } catch {
      setSubmitError(true)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalFrame
      dialogRef={dialogRef}
      onClose={onClose}
      labelledBy="feedback-modal-title"
      panelClassName={MODAL_PANEL_CLASS}
    >
      <div className="flex justify-between items-center mb-3">
        <h3 id="feedback-modal-title" className="modal-title">
          Send feedback
        </h3>
        <CloseIconButton onClick={onClose} />
      </div>

      {sent ? (
        <div className="text-center">
          <p role="status" className="text-mtg-text mb-4 leading-relaxed">
            Thanks — your feedback was sent!
          </p>
          <button
            ref={sentCloseRef}
            type="button"
            onClick={onClose}
            className="btn btn-primary px-4"
          >
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <p className="text-sm text-mtg-text-muted">
            Found a bug or have an idea? It goes straight to the developer.
          </p>

          <div className="flex gap-1" role="group" aria-label="Feedback type">
            {TYPE_OPTIONS.map(option => (
              <button
                key={option.value}
                type="button"
                onClick={() => setType(option.value)}
                aria-pressed={type === option.value}
                className={`btn ${type === option.value ? 'btn-primary' : ''}`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div>
            <textarea
              ref={initialFocusRef}
              value={message}
              onChange={e => setMessage(e.target.value)}
              rows={5}
              aria-label="Message"
              aria-invalid={errors.message ? true : undefined}
              aria-describedby={errors.message ? 'feedback-message-error' : undefined}
              placeholder="What happened, or what would you like to see?"
              className="field block h-auto w-full"
            />
            {errors.message && (
              <p id="feedback-message-error" className="hint hint-danger mt-1">
                {errors.message}
              </p>
            )}
          </div>

          <div>
            <input
              type="text"
              value={email}
              onChange={e => setEmail(e.target.value)}
              aria-label="Email (optional)"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'feedback-email-error' : undefined}
              placeholder="Email (optional — if you'd like a reply)"
              className="field w-full"
            />
            {errors.email && (
              <p id="feedback-email-error" className="hint hint-danger mt-1">
                {errors.email}
              </p>
            )}
          </div>

          {submitError && (
            <p role="alert" className="hint hint-danger">
              Your feedback could not be sent. Please try again.
            </p>
          )}

          <div className="flex justify-end">
            <button type="submit" disabled={submitting} className="btn btn-primary px-4">
              {submitting ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      )}
    </ModalFrame>
  )
}
