import type { TimeLog } from '@/types'

// How long a clocked-in employee has to resume screen sharing after it stops
// running (page reload, new tab, restored session) before being clocked out.
export const CAPTURE_RESUME_GRACE_MS = 3 * 60_000

const KEY_PREFIX = '__dt_capture_resume_'

// A working session must always have screen capture running. Lunch is a
// break, so capture is not required then.
export function needsCaptureResume(log: TimeLog | null, isCapturing: boolean): boolean {
  return !!log && log.status === 'working' && !isCapturing
}

// The deadline is kept in sessionStorage per session so reloading the page
// does not restart the grace period. The server-side watchdog
// (check_screen_capture_gaps) covers anything the browser cannot.
export function getResumeDeadline(logId: string, now: number): number {
  const key = KEY_PREFIX + logId
  try {
    const stored = Number(sessionStorage.getItem(key))
    if (Number.isFinite(stored) && stored > 0) return stored
    const deadline = now + CAPTURE_RESUME_GRACE_MS
    sessionStorage.setItem(key, String(deadline))
    return deadline
  } catch {
    return now + CAPTURE_RESUME_GRACE_MS
  }
}

export function clearResumeDeadline(logId: string): void {
  try {
    sessionStorage.removeItem(KEY_PREFIX + logId)
  } catch {
    // storage unavailable — nothing to clear
  }
}
