export function workedMinutes(
  clockIn: string,
  clockOut: string | Date,
  lunchStartedAt?: string | Date | null,
  completedLunchMinutes = 0,
): number {
  const startMs = new Date(clockIn).getTime()
  const endMs = new Date(clockOut).getTime()
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0

  const lunchStartMs = lunchStartedAt ? new Date(lunchStartedAt).getTime() : Number.NaN
  const lunchMs = Number.isFinite(lunchStartMs)
    ? Math.max(0, endMs - Math.max(startMs, lunchStartMs))
    : 0
  const completedLunchMs = Number.isFinite(completedLunchMinutes)
    ? Math.max(0, completedLunchMinutes) * 60_000
    : 0

  return Math.max(0, Math.round((endMs - startMs - lunchMs - completedLunchMs) / 60_000))
}
