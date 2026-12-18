/** A round "?" whose tooltip explains the control beside it. */
export function HelpTip({ text }: { text: string }) {
  return (
    <span
      className="inline-flex size-4 cursor-help items-center justify-center rounded-full bg-mtg-text-muted/20 text-xs text-mtg-text-muted"
      title={text}
    >
      ?
    </span>
  )
}
