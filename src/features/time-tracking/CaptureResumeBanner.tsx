import { useEffect, useState } from 'react'

const TICK_MS = 15_000

interface CaptureResumeBannerProps {
  required: boolean
  deadline: number | null
  onResume: () => void
  /** Injected clock for tests; defaults to a ticking Date.now(). */
  now?: number
}

// Shown on every page while an employee is clocked in and working but screen
// capture is not running (e.g. after a page reload).
export function CaptureResumeBanner({ required, deadline, onResume, now }: CaptureResumeBannerProps) {
  const [tick, setTick] = useState(() => Date.now())

  useEffect(() => {
    if (!required || now !== undefined) return
    const id = setInterval(() => setTick(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [required, now])

  if (!required) return null

  const current = now ?? tick
  const minutesLeft = deadline ? Math.max(0, Math.ceil((deadline - current) / 60_000)) : null

  return (
    <div
      role="alert"
      className="mb-4 flex flex-col gap-3 rounded-xl border border-pink-200 bg-pink-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="text-sm">
        <p className="font-semibold text-pink-800">Screen sharing has stopped — your time is not being verified.</p>
        <p className="text-pink-700 mt-0.5">
          Share your browser window again to keep working.
          {minutesLeft !== null && ` You will be clocked out in ${minutesLeft} min.`} Your admin is alerted when captures stay off.
        </p>
      </div>
      <button
        type="button"
        onClick={onResume}
        className="shrink-0 rounded-lg bg-brand-gradient px-4 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2"
      >
        Resume screen sharing
      </button>
    </div>
  )
}
