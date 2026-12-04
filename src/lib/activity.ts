// Shared idle threshold: how long a clocked-in session can go without real
// mouse/keyboard/scroll input before it's surfaced as "Idle" to Admin/Manager.
// Matches ClockContext's STALE_MS (abandoned-session detection) so there's a
// single consistent definition of "20 minutes" across the app.
//
// Note: this only drives the cosmetic "Idle" badge. There is deliberately no
// corresponding auto clock-out — DigiTracker's own screen-capture tab sits in
// the background while staff work in other applications, so in-page
// mousemove/keydown/scroll listeners cannot observe genuine activity and
// would falsely disconnect people who are actively working elsewhere.
export const IDLE_THRESHOLD_MS = 20 * 60 * 1000

export type PresenceStatus = 'online' | 'idle' | 'offline'

export function isIdle(lastActivityAt: string | null | undefined, now = Date.now()): boolean {
  if (!lastActivityAt) return false
  const timestamp = new Date(lastActivityAt).getTime()
  return Number.isFinite(timestamp) && now - timestamp > IDLE_THRESHOLD_MS
}

export function getPresenceStatus(
  status: string | null | undefined,
  sessionDate: string | null | undefined,
  businessDate: string,
  lastSeenAt: string | null | undefined,
  lastActivityAt: string | null | undefined,
  now = Date.now(),
): PresenceStatus {
  if ((status !== 'working' && status !== 'lunch') || sessionDate !== businessDate || !lastSeenAt) {
    return 'offline'
  }

  const lastSeenMs = new Date(lastSeenAt).getTime()
  if (!Number.isFinite(lastSeenMs) || now - lastSeenMs > IDLE_THRESHOLD_MS) return 'offline'
  if (status === 'working' && isIdle(lastActivityAt, now)) return 'idle'
  return 'online'
}
