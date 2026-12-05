import type { IntervalRow } from './activitySummary'

interface Props {
  intervals: IntervalRow[]
  timezone: string
}

function fmt(iso: string, timezone: string): string {
  return new Date(iso).toLocaleTimeString('en-SG', { hour: '2-digit', minute: '2-digit', timeZone: timezone })
}

/** One bar per 5 minutes; height and colour show the active share. */
export function ActivityTimeline({ intervals, timezone }: Props) {
  if (intervals.length === 0) {
    return <p className="text-sm text-slate-500">No activity recorded for this day.</p>
  }
  return (
    <figure>
      <div className="flex h-16 items-end gap-px overflow-x-auto rounded-lg bg-slate-50 p-2" role="img"
        aria-label={`Activity in 5-minute blocks from ${fmt(intervals[0].bucket_start, timezone)} to ${fmt(intervals[intervals.length - 1].bucket_start, timezone)}`}>
        {intervals.map(i => {
          const total = i.active_seconds + i.idle_seconds + i.locked_seconds
          const share = total > 0 ? i.active_seconds / total : 0
          const color = share >= 0.7 ? 'bg-emerald-500' : share >= 0.4 ? 'bg-amber-400' : 'bg-rose-400'
          return (
            <div
              key={i.bucket_start}
              title={`${fmt(i.bucket_start, timezone)} — ${Math.round(share * 100)}% active`}
              className={`w-2 shrink-0 rounded-sm ${color}`}
              style={{ height: `${Math.max(8, Math.round(share * 100))}%` }}
            />
          )
        })}
      </div>
      <figcaption className="mt-1 flex justify-between text-[11px] text-slate-400">
        <span>{fmt(intervals[0].bucket_start, timezone)}</span>
        <span className="flex gap-3">
          <span><span className="inline-block h-2 w-2 rounded-sm bg-emerald-500" /> 70%+</span>
          <span><span className="inline-block h-2 w-2 rounded-sm bg-amber-400" /> 40–69%</span>
          <span><span className="inline-block h-2 w-2 rounded-sm bg-rose-400" /> under 40%</span>
        </span>
        <span>{fmt(intervals[intervals.length - 1].bucket_start, timezone)}</span>
      </figcaption>
    </figure>
  )
}
