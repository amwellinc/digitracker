import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { zonedParts, zonedToUtcIso, addDays, type Shift } from './rosterUtils'

interface Props {
  userId: string
  timezone: string
  today: string
}

function startsIn(iso: string, now: number): string {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60_000)
  if (minutes <= 0) return 'started'
  if (minutes < 60) return `starts in ${minutes} min`
  return `starts in ${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

/** "Your shift today: 09:00–18:00 · Front desk" on the Time Tracking page. */
export function TodayShiftCard({ userId, timezone, today }: Props) {
  const [shifts, setShifts] = useState<Shift[]>([])
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    void supabase.from('shifts')
      .select('id, user_id, start_at, end_at, break_minutes, title, location, notes, status')
      .eq('user_id', userId).eq('status', 'published')
      .gte('start_at', zonedToUtcIso(today, '00:00', timezone))
      .lt('start_at', zonedToUtcIso(addDays(today, 1), '00:00', timezone))
      .order('start_at')
      .then(({ data }) => setShifts((data ?? []) as Shift[]))
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [userId, timezone, today])

  if (shifts.length === 0) return null
  return (
    <section aria-label="Your shift today" className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 px-5 py-3 text-sm">
      <span aria-hidden="true" className="text-lg">🗓</span>
      <span className="flex-1 min-w-[14rem] text-violet-900">
        <strong>Your shift today:</strong>{' '}
        {shifts.map((s, i) => (
          <span key={s.id}>
            {i > 0 && ', '}
            {zonedParts(s.start_at, timezone).time}–{zonedParts(s.end_at, timezone).time}
            {s.title ? ` · ${s.title}` : ''}{s.location ? ` · ${s.location}` : ''}
            {new Date(s.end_at).getTime() > now && <span className="text-violet-700"> ({startsIn(s.start_at, now)})</span>}
          </span>
        ))}
      </span>
      <Link to="/roster" className="font-semibold text-violet-700 hover:underline">View roster →</Link>
    </section>
  )
}
