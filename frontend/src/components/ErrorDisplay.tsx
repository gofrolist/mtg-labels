interface ErrorDisplayProps {
  message: string
}

export function ErrorDisplay({ message }: ErrorDisplayProps) {
  return (
    <div
      role="alert"
      className="px-4 py-3 bg-mtg-danger/10 border border-mtg-danger/40 rounded-lg text-mtg-danger"
    >
      {message}
    </div>
  )
}
