import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { ActivityLedger, type ActivityState } from '@/lib/activityLedger'
import type { TimeLog } from '@/types'

// Browser Idle Detection API (Chrome 94+, Edge): reports idle/locked for the
// whole computer, not just this tab — which is what makes activity % honest
// while staff work in other applications. Not in TypeScript's DOM lib yet.
interface IdleDetectorLike extends EventTarget {
  userState: 'active' | 'idle' | null
  screenState: 'locked' | 'unlocked' | null
  start(options: { threshold: number; signal: AbortSignal }): Promise<void>
}
interface IdleDetectorCtor {
  new (): IdleDetectorLike
  requestPermission(): Promise<'granted' | 'denied'>
}
function getIdleDetector(): IdleDetectorCtor | null {
  const ctor = (window as unknown as { IdleDetector?: IdleDetectorCtor }).IdleDetector
  return typeof ctor === 'function' ? ctor : null
}

export type TrackerStatus = 'off' | 'unsupported' | 'needs-permission' | 'denied' | 'tracking'

export interface PendingIdle {
  id: string
  startedAt: string
  endedAt: string
  minutes: number
}

const IDLE_THRESHOLD_MS = 60_000 // browser minimum
const FLUSH_MS = 60_000

function stateFrom(detector: IdleDetectorLike): ActivityState {
  if (detector.screenState === 'locked') return 'locked'
  return detector.userState === 'idle' ? 'idle' : 'active'
}

async function readPermission(): Promise<'granted' | 'denied' | 'prompt'> {
  try {
    const status = await navigator.permissions.query({ name: 'idle-detection' as PermissionName })
    return status.state as 'granted' | 'denied' | 'prompt'
  } catch {
    return 'prompt'
  }
}

async function sendBuckets(ledger: ActivityLedger, at: number): Promise<void> {
  for (const b of ledger.flush(at)) {
    const { error } = await supabase.rpc('record_activity', {
      p_bucket_start: new Date(b.bucketStart).toISOString(),
      p_active_seconds: Math.round(b.active),
      p_idle_seconds: Math.round(b.idle),
      p_locked_seconds: Math.round(b.locked),
    })
    if (error) console.warn('record_activity failed:', error.message)
  }
}

export function useActivityTracker(activeLog: TimeLog | null, userId: string | null) {
  const [status, setStatus] = useState<TrackerStatus>('off')
  const [pending, setPending] = useState<PendingIdle[]>([])
  const [permissionTick, setPermissionTick] = useState(0)
  const working = activeLog?.status === 'working'
  const logId = activeLog?.id ?? null

  const loadPending = useCallback(async () => {
    if (!userId) return
    const { data } = await supabase
      .from('idle_periods')
      .select('id, started_at, ended_at, minutes')
      .eq('user_id', userId)
      .eq('decision', 'pending')
      .gte('started_at', new Date(Date.now() - 48 * 3600_000).toISOString())
      .order('started_at', { ascending: true })
    setPending((data ?? []).map(r => ({
      id: r.id as string,
      startedAt: r.started_at as string,
      endedAt: r.ended_at as string,
      minutes: r.minutes as number,
    })))
  }, [userId])

  useEffect(() => { void loadPending() }, [loadPending])

  // Ref so the long-lived detector effect always sees the latest loader.
  const loadPendingRef = useRef(loadPending)
  loadPendingRef.current = loadPending

  useEffect(() => {
    if (!working || !logId) { setStatus('off'); return }
    const Detector = getIdleDetector()
    if (!Detector) { setStatus('unsupported'); return }

    const controller = new AbortController()
    let ledger: ActivityLedger | null = null
    let flushTimer: ReturnType<typeof setInterval> | null = null
    let cancelled = false

    void (async () => {
      const permission = await readPermission()
      if (cancelled) return
      if (permission === 'denied') { setStatus('denied'); return }
      if (permission === 'prompt') { setStatus('needs-permission'); return }

      const detector = new Detector()
      try {
        await detector.start({ threshold: IDLE_THRESHOLD_MS, signal: controller.signal })
      } catch {
        if (!cancelled) setStatus('needs-permission')
        return
      }
      if (cancelled) return
      ledger = new ActivityLedger(Date.now(), stateFrom(detector))
      setStatus('tracking')

      detector.addEventListener('change', () => {
        if (!ledger) return
        const now = Date.now()
        const next = stateFrom(detector)
        const stretch = ledger.setState(next, now, next === 'active' ? undefined : now - IDLE_THRESHOLD_MS)
        if (stretch) {
          void supabase.rpc('record_idle_period', {
            p_started_at: new Date(stretch.startedAt).toISOString(),
            p_ended_at: new Date(stretch.endedAt).toISOString(),
          }).then(({ data, error }) => {
            if (error) console.warn('record_idle_period failed:', error.message)
            else if (data) void loadPendingRef.current()
          })
        }
      })
      flushTimer = setInterval(() => { if (ledger) void sendBuckets(ledger, Date.now()) }, FLUSH_MS)
    })()

    return () => {
      cancelled = true
      controller.abort()
      if (flushTimer) clearInterval(flushTimer)
      if (ledger) void sendBuckets(ledger, Date.now())
    }
  }, [working, logId, permissionTick])

  /** Must run from a click (browser requires a user gesture). */
  const requestPermission = useCallback(async () => {
    const Detector = getIdleDetector()
    if (!Detector) return
    try {
      const result = await Detector.requestPermission()
      setStatus(result === 'granted' ? 'off' : 'denied')
      setPermissionTick(t => t + 1)
    } catch {
      setStatus('denied')
    }
  }, [])

  const resolveIdle = useCallback(async (id: string, decision: 'worked' | 'break', note?: string) => {
    const { error } = await supabase.rpc('resolve_idle_period', { p_id: id, p_decision: decision, p_note: note ?? null })
    if (error) throw new Error(error.message)
    setPending(prev => prev.filter(p => p.id !== id))
  }, [])

  return { status, pending, requestPermission, resolveIdle }
}
