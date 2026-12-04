import { IDLE_THRESHOLD_MS, isIdle } from '@/lib/activity'

export type PresenceStatus = 'online' | 'idle' | 'offline'

// Matches TeamAvatarRow.tsx's existing presence semantics exactly, so
// Idle applies only while working; stale heartbeats are offline even when
// the database row still has an active status.
export function presenceFromStatus(
  status: 'working' | 'lunch' | null,
  lastActivityAt: string | null,
  lastSeenAt: string | null,
  now = Date.now(),
): PresenceStatus {
  if (!status || !lastSeenAt) return 'offline'
  const heartbeatMs = new Date(lastSeenAt).getTime()
  if (!Number.isFinite(heartbeatMs) || now - heartbeatMs > IDLE_THRESHOLD_MS) return 'offline'
  if (status === 'working' && isIdle(lastActivityAt, now)) return 'idle'
  return 'online'
}
