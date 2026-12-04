import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { useScreenCapture } from '@/hooks/useScreenCapture'
import { useSubAccountTimezone } from '@/hooks/useSubAccountTimezone'
import type { TimeLog } from '@/types'
import { nextMidnightInTz, todayInTz } from '@/lib/timezone'
import { IDLE_THRESHOLD_MS } from '@/lib/activity'
import { workedMinutes } from './timeLogUtils'
import { clearResumeDeadline, getResumeDeadline, needsCaptureResume } from './captureGuard'

const SUPABASE_URL     = import.meta.env.VITE_SUPABASE_URL as string
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string
const HEARTBEAT_MS      = 2 * 60 * 1000   // ping DB every 2 min while clocked in
const STALE_MS          = IDLE_THRESHOLD_MS  // >20 min heartbeat gap = abandoned session (tab/browser gone)
// Real mouse/keyboard/scroll input on THIS tab, fed into last_activity_at for
// the cosmetic "Idle" badge (see lib/activity.ts). Deliberately does NOT drive
// any auto clock-out: DigiTracker's tab sits in the background while staff
// work in other applications, so these page-scoped listeners see no events
// during genuine work and would otherwise force-disconnect active users.
const ACTIVITY_EVENTS   = ['mousemove', 'keydown', 'scroll', 'click', 'touchstart'] as const

// Module-level token cache — kept fresh by the Supabase auth listener so
// pagehide/beforeunload handlers can call fetch() without an async look-up.
let _authToken = ''
supabase.auth.onAuthStateChange((_ev, session) => {
  _authToken = session?.access_token ?? ''
})

interface ClockContextValue {
  activeLog:        TimeLog | null
  dayMinutes:       number
  lunchStart:       Date | null
  isCapturing:      boolean
  captureError:     string | null
  clockError:       string | null
  /** Clocked in and working, but screen capture is not running. */
  captureResumeRequired: boolean
  /** Epoch ms when the session is clocked out unless sharing resumes. */
  captureResumeDeadline: number | null
  handleResumeCapture: () => Promise<void>
  handleClockIn:    () => Promise<void>
  handleClockOut:   () => Promise<void>
  handleStartLunch: () => Promise<void>
  handleEndLunch:   () => Promise<void>
}

const ClockContext = createContext<ClockContextValue | null>(null)

export function useClockContext() {
  const ctx = useContext(ClockContext)
  if (!ctx) throw new Error('useClockContext must be used within ClockProvider')
  return ctx
}

export function ClockProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const timezone = useSubAccountTimezone()
  const [activeLog,  setActiveLog]  = useState<TimeLog | null>(null)
  const [dayMinutes, setDayMinutes] = useState(0)
  const [lunchStart, setLunchStart] = useState<Date | null>(null)
  const [clockError, setClockError] = useState<string | null>(null)

  // Always-fresh refs so event handlers and callbacks never capture stale values
  const activeLogRef  = useRef<TimeLog | null>(null)
  const lunchStartRef = useRef<Date | null>(null)
  const userRef       = useRef(user)
  activeLogRef.current  = activeLog
  lunchStartRef.current = lunchStart
  userRef.current       = user

  // Last genuine mouse/keyboard/scroll input — distinct from last_seen_at,
  // which only proves the tab is alive, not that anyone is present.
  const lastActivityRef = useRef<number>(Date.now())

  useEffect(() => {
    const markActive = () => { lastActivityRef.current = Date.now() }
    ACTIVITY_EVENTS.forEach(e => window.addEventListener(e, markActive, { passive: true }))
    return () => ACTIVITY_EVENTS.forEach(e => window.removeEventListener(e, markActive))
  }, [])

  // ── Forced clock-out (screen share ended by user in browser) ───────────
  const handleForcedClockOut = useCallback(async () => {
    const log = activeLogRef.current
    if (!log) return
    let currentLog = log
    const today = todayInTz(timezone)
    if (log.date !== today) {
      const { data: current, error: loadError } = await supabase
        .from('time_logs')
        .select('*')
        .eq('user_id', log.user_id)
        .eq('date', today)
        .in('status', ['working', 'lunch'])
        .maybeSingle()
      if (loadError) {
        setClockError(`Could not refresh today's time session: ${loadError.message}`)
        return
      }
      if (!current) {
        setActiveLog(null)
        setLunchStart(null)
        return
      }
      currentLog = current as TimeLog
    }

    const now = new Date()
    const lunchStartedAt = currentLog.status === 'lunch'
      ? currentLog.lunch_started_at ?? lunchStartRef.current
      : null
    const total = workedMinutes(currentLog.clock_in, now, lunchStartedAt, currentLog.lunch_minutes)
    const { data, error } = await supabase.from('time_logs')
      .update({ clock_out: now.toISOString(), status: 'clocked_out', total_minutes: total })
      .eq('id', currentLog.id)
      .in('status', ['working', 'lunch'])
      .select('id')
      .maybeSingle()
    if (error) {
      setClockError(`Could not close the time session: ${error.message}`)
      return
    }
    if (!data) {
      setClockError('The time session has already ended. Refresh the page to see the latest status.')
      return
    }
    setDayMinutes(p => currentLog.date === log.date ? p + total : total)
    setActiveLog(null)
    setLunchStart(null)
  }, [timezone])

  const {
    isCapturing,
    error: captureError,
    start: startCapture,
    stop:  stopCapture,
  } = useScreenCapture(handleForcedClockOut)

  // ── Capture guard: a working session must have screen capture running ──
  // A restored session (reload, new tab, midnight rollover) has no capture
  // until the employee re-shares. Give them a short grace period, then clock
  // them out — the same outcome as stopping the share mid-session.
  const captureResumeRequired = needsCaptureResume(activeLog, isCapturing)
  const [captureResumeDeadline, setCaptureResumeDeadline] = useState<number | null>(null)
  const forcedClockOutRef = useRef(handleForcedClockOut)
  forcedClockOutRef.current = handleForcedClockOut
  const activeLogId = activeLog?.id ?? null

  useEffect(() => {
    if (!activeLogId) { setCaptureResumeDeadline(null); return }
    if (!captureResumeRequired) {
      clearResumeDeadline(activeLogId)
      setCaptureResumeDeadline(null)
      return
    }
    const deadline = getResumeDeadline(activeLogId, Date.now())
    setCaptureResumeDeadline(deadline)
    const timer = setTimeout(() => {
      clearResumeDeadline(activeLogId)
      void forcedClockOutRef.current()
    }, Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [activeLogId, captureResumeRequired])

  const handleResumeCapture = useCallback(async () => {
    const ok = await startCapture()
    if (ok) setClockError(null)
  }, [startCapture])

  // ── On mount: restore today's session + detect stale abandoned logs ────
  useEffect(() => {
    if (!user) return
    const today = todayInTz(timezone)

    async function init() {
      // Detect page reload (F5/Ctrl+R) vs first-time navigation.
      // We use this below to restore a session that the pagehide keepalive
      // may have falsely clocked out during the reload.
      const navEntry = (
        performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      )
      const wasReloaded = navEntry?.type === 'reload'

      // If the user explicitly clicked Clock Out, a sessionStorage flag is set so we
      // don't accidentally restore that intentional clock-out on a subsequent reload.
      const hadExplicitClkout = sessionStorage.getItem('__dt_explicit_clkout') === 'true'
      sessionStorage.removeItem('__dt_explicit_clkout')

      const { data } = await supabase
        .from('time_logs')
        .select('*')
        .eq('user_id', user!.id)
        .eq('date', today)
        .order('clock_in', { ascending: false })

      if (!data) return
      const logs = data as TimeLog[]
      const completed = logs.filter(l => l.status === 'clocked_out')
      setDayMinutes(completed.reduce((s, l) => s + (l.total_minutes ?? 0), 0))

      const active = logs.find(l => l.status === 'working' || l.status === 'lunch')

      if (!active) {
        // On a page reload the pagehide keepalive may have clocked out a session
        // that was genuinely live. Detect this by finding a session clocked out
        // within the last 30 s and no explicit user clock-out.
        if (wasReloaded && !hadExplicitClkout) {
          const justClkedOut = logs.find(l =>
            l.status === 'clocked_out' &&
            l.clock_out &&
            Date.now() - new Date(l.clock_out).getTime() < 30_000,
          )
          if (justClkedOut) {
            const { data: restored } = await supabase
              .from('time_logs')
              .update({
                status: justClkedOut.lunch_started_at ? 'lunch' : 'working',
                clock_out: null,
                total_minutes: null,
              })
              .eq('id', justClkedOut.id)
              .select()
              .single()
            if (restored) {
              // Subtract the (now-invalid) total_minutes that was tallied above
              setDayMinutes(prev => Math.max(0, prev - (justClkedOut.total_minutes ?? 0)))
              const restoredLog = restored as TimeLog
              lastActivityRef.current = new Date(restoredLog.last_activity_at ?? restoredLog.clock_in).getTime()
              setActiveLog(restoredLog)
              setLunchStart(restoredLog.status === 'lunch'
                ? new Date(restoredLog.lunch_started_at ?? restoredLog.last_seen_at ?? restoredLog.clock_in)
                : null)
            }
          }
        }
        return
      }

      // Detect abandoned session (browser/laptop closed without clock-out)
      if (active.last_seen_at) {
        const gapMs = Date.now() - new Date(active.last_seen_at).getTime()
        if (gapMs > STALE_MS) {
          // Clock out at the time of last heartbeat
          const clockOut = active.last_seen_at
          const lunchStart = active.lunch_started_at
            ?? (active.status === 'lunch' ? active.last_seen_at : null)
          const total = workedMinutes(active.clock_in, clockOut, lunchStart, active.lunch_minutes)
          await supabase.from('time_logs')
            .update({ clock_out: clockOut, status: 'clocked_out', total_minutes: total })
            .eq('id', active.id)
          setDayMinutes(p => p + total)
          return
        }
      }

      // Session looks live — restore it. Screen capture cannot be restarted
      // without a user gesture, so the capture guard below shows a "Resume
      // screen sharing" prompt and clocks out if it is not resumed in time.
      lastActivityRef.current = new Date(active.last_activity_at ?? active.clock_in).getTime()
      setActiveLog(active)
      setLunchStart(active.status === 'lunch'
        ? new Date(active.lunch_started_at ?? active.last_seen_at ?? active.clock_in)
        : null)
    }

    void init()
  }, [user, timezone])

  // ── Visibility change: re-validate session when page becomes visible ─────
  // Handles the laptop-close scenario: the page lives in background (BFCache),
  // the keepalive fired and wrote clocked_out to DB, but React state still
  // holds the old activeLog. When the lid opens and tab regains focus,
  // re-check DB so the UI reflects the actual current state.
  useEffect(() => {
    if (!user) return

    const handleVisible = async () => {
      if (document.visibilityState !== 'visible') return
      const log = activeLogRef.current
      if (!log) return

      const { data } = await supabase
        .from('time_logs')
        .select('*')
        .eq('id', log.id)
        .single()

      if (!data) return
      const fresh = data as TimeLog

      if (fresh.status === 'clocked_out') {
        const today = todayInTz(timezone)
        if (today !== fresh.date) {
          const { data: current, error } = await supabase
            .from('time_logs')
            .select('*')
            .eq('user_id', user.id)
            .eq('date', today)
            .in('status', ['working', 'lunch'])
            .maybeSingle()
          if (error) {
            setClockError(`Could not restore today's time session: ${error.message}`)
            return
          }
          if (current) {
            const currentLog = current as TimeLog
            lastActivityRef.current = new Date(currentLog.last_activity_at ?? currentLog.clock_in).getTime()
            setDayMinutes(0)
            setActiveLog(currentLog)
            setLunchStart(currentLog.status === 'lunch'
              ? new Date(currentLog.lunch_started_at ?? currentLog.last_seen_at ?? currentLog.clock_in)
              : null)
            return
          }
        }
        setDayMinutes(p => p + (fresh.total_minutes ?? 0))
        stopCapture()
        setActiveLog(null)
        setLunchStart(null)
        return
      }

      if (fresh.last_seen_at) {
        const gapMs = Date.now() - new Date(fresh.last_seen_at).getTime()
        if (gapMs > STALE_MS) {
          const clockOut = fresh.last_seen_at
          const lunchStart = fresh.lunch_started_at
            ?? (fresh.status === 'lunch' ? fresh.last_seen_at : null)
          const total = workedMinutes(fresh.clock_in, clockOut, lunchStart, fresh.lunch_minutes)
          const { error } = await supabase.from('time_logs')
            .update({ clock_out: clockOut, status: 'clocked_out', total_minutes: total })
            .eq('id', fresh.id)
          if (error) {
            setClockError(`Could not close the stale time session: ${error.message}`)
            return
          }
          setDayMinutes(p => p + total)
          stopCapture()
          setActiveLog(null)
          setLunchStart(null)
          return
        }
      }

    }

    document.addEventListener('visibilitychange', handleVisible)
    return () => document.removeEventListener('visibilitychange', handleVisible)
  }, [user, timezone, stopCapture])

  // ── Heartbeat: stamp last_seen_at every 2 min while clocked in ─────────
  useEffect(() => {
    if (!activeLog || activeLog.status === 'clocked_out') return

    const beat = async () => {
      const { data, error } = await supabase.from('time_logs')
        .update({
          last_seen_at: new Date().toISOString(),
          last_activity_at: new Date(lastActivityRef.current).toISOString(),
        })
        .eq('id', activeLog.id)
        .in('status', ['working', 'lunch'])
        .select('id')
        .maybeSingle()
      // On failure the most common cause is an expired auth token.
      // Refresh the session so the next beat succeeds.
      if (error) { await supabase.auth.refreshSession(); return }
      if (data) return

      const today = todayInTz(timezone)
      const { data: current, error: loadError } = await supabase
        .from('time_logs')
        .select('*')
        .eq('user_id', user?.id ?? activeLog.user_id)
        .eq('date', today)
        .in('status', ['working', 'lunch'])
        .maybeSingle()
      if (loadError) {
        setClockError(`Could not refresh today's time session: ${loadError.message}`)
        return
      }
      if (current) {
        const currentLog = current as TimeLog
        lastActivityRef.current = new Date(currentLog.last_activity_at ?? currentLog.clock_in).getTime()
        setDayMinutes(0)
        setActiveLog(currentLog)
        setLunchStart(currentLog.status === 'lunch'
          ? new Date(currentLog.lunch_started_at ?? currentLog.last_seen_at ?? currentLog.clock_in)
          : null)
        return
      }
      stopCapture()
      setActiveLog(null)
      setLunchStart(null)
    }

    void beat()  // immediate first beat
    const id = setInterval(beat, HEARTBEAT_MS)
    return () => clearInterval(id)
  }, [activeLog?.id, activeLog?.status, timezone, stopCapture, user?.id])  // re-run when log changes, not on every render

  // The database rollover runs on a one-minute schedule. Reconcile this tab
  // shortly after the workspace's local midnight, then retry while the job runs.
  useEffect(() => {
    if (!activeLog || !user || activeLog.status === 'clocked_out') return

    let timeout: ReturnType<typeof setTimeout>
    let retries = 0
    let cancelled = false
    const checkForRollover = async () => {
      if (cancelled) return
      const today = todayInTz(timezone)
      if (activeLogRef.current?.date === today) return

      const { data, error } = await supabase
        .from('time_logs')
        .select('*')
        .eq('user_id', user.id)
        .eq('date', today)
        .in('status', ['working', 'lunch'])
        .maybeSingle()
      if (cancelled) return
      if (error) {
        setClockError(`Could not refresh today's time session: ${error.message}`)
      } else if (data) {
        const currentLog = data as TimeLog
        lastActivityRef.current = new Date(currentLog.last_activity_at ?? currentLog.clock_in).getTime()
        setDayMinutes(0)
        setActiveLog(currentLog)
        setLunchStart(currentLog.status === 'lunch'
          ? new Date(currentLog.lunch_started_at ?? currentLog.last_seen_at ?? currentLog.clock_in)
          : null)
        return
      }

      if (retries < 12) {
        retries += 1
        timeout = setTimeout(() => { void checkForRollover() }, 10_000)
      }
    }

    const boundary = nextMidnightInTz(new Date(), timezone)
    timeout = setTimeout(() => { void checkForRollover() }, Math.max(0, boundary.getTime() - Date.now() + 10_000))
    return () => {
      cancelled = true
      clearTimeout(timeout)
    }
  }, [activeLog?.id, activeLog?.date, activeLog?.status, timezone, user?.id])

  // ── Keepalive clock-out: fires when browser/tab truly closes ───────────
  // fetch with keepalive:true is the only reliable way to send a request
  // during page unload.
  //
  // beforeunload is intentionally NOT registered here: it fires on every
  // F5/Ctrl+R page reload too, which would clock out staff who refresh the
  // page.  pagehide with persisted=false is the correct signal for a genuine
  // page unload (close/navigate away).  init() handles the reload edge case
  // by detecting a recently clocked-out session and restoring it.
  useEffect(() => {
    const clockOutNow = () => {
      const log = activeLogRef.current
      if (!log || !_authToken) return
      const clockOut = new Date().toISOString()
      const lunchStartedAt = log.status === 'lunch'
        ? log.lunch_started_at ?? lunchStartRef.current
        : null
      const total = workedMinutes(log.clock_in, clockOut, lunchStartedAt, log.lunch_minutes)
      fetch(`${SUPABASE_URL}/rest/v1/time_logs?id=eq.${log.id}`, {
        method:    'PATCH',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'apikey':        SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${_authToken}`,
          'Prefer':        'return=minimal',
        },
        body: JSON.stringify({ clock_out: clockOut, status: 'clocked_out', total_minutes: total }),
      }).catch(() => {})
    }

    const handlePageHide = (e: PageTransitionEvent) => {
      // persisted=true means the page is entering the BFCache (tab switch on
      // some browsers) — the user will return, so don't clock them out.
      if (e.persisted) return
      clockOutNow()
    }

    window.addEventListener('pagehide', handlePageHide as EventListener)
    return () => {
      window.removeEventListener('pagehide', handlePageHide as EventListener)
    }
  }, [])

  // ── Clock actions ────────────────────────────────────────────────────────
  const resolveCurrentActiveLog = useCallback(async (log: TimeLog): Promise<TimeLog | null> => {
    const today = todayInTz(timezone)
    if (log.date === today) return log

    const { data, error } = await supabase
      .from('time_logs')
      .select('*')
      .eq('user_id', log.user_id)
      .eq('date', today)
      .in('status', ['working', 'lunch'])
      .maybeSingle()
    if (error) {
      setClockError(`Could not refresh today's time session: ${error.message}`)
      return null
    }
    if (!data) {
      setClockError('Your time session is no longer active. Refresh the page before clocking in again.')
      return null
    }

    const currentLog = data as TimeLog
    lastActivityRef.current = new Date(currentLog.last_activity_at ?? currentLog.clock_in).getTime()
    setDayMinutes(0)
    setActiveLog(currentLog)
    setLunchStart(currentLog.status === 'lunch'
      ? new Date(currentLog.lunch_started_at ?? currentLog.last_seen_at ?? currentLog.clock_in)
      : null)
    return currentLog
  }, [timezone])

  const handleClockIn = useCallback(async () => {
    const u = userRef.current
    if (!u) return

    const today = todayInTz(timezone)

    // Prevent duplicate: if an active session already exists in DB, restore it
    const { data: existing } = await supabase
      .from('time_logs')
      .select('*')
      .eq('user_id', u.id)
      .eq('date', today)
      .in('status', ['working', 'lunch'])
      .maybeSingle()

    if (existing) {
      // Re-joining an open session still needs screen sharing — restoring it
      // without capture is how sessions ran for days with no screenshots.
      const existingLog = existing as TimeLog
      if (existingLog.status === 'working' && !isCapturing && !(await startCapture())) return
      lastActivityRef.current = new Date(existingLog.last_activity_at ?? existingLog.clock_in).getTime()
      setActiveLog(existingLog)
      setLunchStart(existingLog.status === 'lunch'
        ? new Date(existingLog.lunch_started_at ?? existingLog.last_seen_at ?? existingLog.clock_in)
        : null)
      return
    }

    const ok = await startCapture()
    if (!ok) return
    lastActivityRef.current = Date.now()
    const now = new Date().toISOString()
    const newLog: TimeLog = {
      id:                crypto.randomUUID(),
      user_id:           u.id,
      date:              today,
      clock_in:          now,
      clock_out:         null,
      status:            'working',
      total_minutes:     0,
      lunch_minutes:     0,
      last_seen_at:      now,
      last_activity_at:  now,
      lunch_started_at:  null,
    }
    setClockError(null)
    let { error } = await supabase.from('time_logs').insert(newLog)
    if (error) {
      // Most common cause: a stale auth token — e.g. the session was issued
      // before an email change (see UsersTab's admin-change-email flow) and
      // still carries the old email claim, so it no longer resolves via
      // auth_user_app_id() server-side even though the cached client-side
      // session still renders fine. Same self-healing refresh the heartbeat
      // below already relies on for this exact class of failure.
      await supabase.auth.refreshSession()
      ;({ error } = await supabase.from('time_logs').insert(newLog))
    }
    if (error) {
      setClockError(`Could not clock in: ${error.message}. If this keeps happening, sign out and sign back in.`)
      return
    }
    setActiveLog(newLog)
  }, [startCapture, isCapturing, timezone])

  const handleClockOut = useCallback(async () => {
    const active = activeLogRef.current
    const u   = userRef.current
    if (!active || !u) return

    // Warn if KPI daily update not submitted (non-blocking)
    const today = todayInTz(timezone)
    const [{ data: kpiLog }, { data: kpiCfg }] = await Promise.all([
      supabase.from('kpi_daily_logs').select('id').eq('user_id', u.id).eq('date', today).maybeSingle(),
      supabase.from('kpis').select('kpi_items, checklists').eq('user_id', u.id).maybeSingle(),
    ])
    const hasKpi = kpiCfg && (
      (Array.isArray((kpiCfg as { kpi_items: unknown[] }).kpi_items) &&
        (kpiCfg as { kpi_items: unknown[] }).kpi_items.length > 0) ||
      (Array.isArray((kpiCfg as { checklists: unknown[] }).checklists) &&
        (kpiCfg as { checklists: unknown[] }).checklists.length > 0)
    )
    if (!kpiLog && hasKpi) {
      const proceed = window.confirm(
        '⚠️  Daily KPI Update not submitted yet.\n\nSubmit your daily update before clocking out.\n\nClock out anyway?'
      )
      if (!proceed) return
    }

    const log = await resolveCurrentActiveLog(active)
    if (!log) return
    const now      = new Date().toISOString()
    const lunchStartedAt = log.status === 'lunch'
      ? log.lunch_started_at ?? lunchStartRef.current
      : null
    const total = workedMinutes(log.clock_in, now, lunchStartedAt, log.lunch_minutes)

    setClockError(null)
    const { data, error } = await supabase.from('time_logs')
      .update({ clock_out: now, status: 'clocked_out', total_minutes: total })
      .eq('id', log.id)
      .in('status', ['working', 'lunch'])
      .select('id')
      .maybeSingle()
    if (error) { setClockError(`Could not clock out: ${error.message}`); return }
    if (!data) {
      setClockError('The time session has already ended. Refresh the page to see the latest status.')
      return
    }

    // Mark user-initiated clock-out so init() won't restore it on reload.
    sessionStorage.setItem('__dt_explicit_clkout', 'true')
    stopCapture()
    setDayMinutes(p => p + total)
    setActiveLog(null)
    setLunchStart(null)
  }, [resolveCurrentActiveLog, stopCapture, timezone])

  const handleStartLunch = useCallback(async () => {
    const active = activeLogRef.current
    if (!active) return
    const log = await resolveCurrentActiveLog(active)
    if (!log) return
    setClockError(null)
    const lunchStartedAt = new Date().toISOString()
    const { data, error } = await supabase.from('time_logs')
      .update({ status: 'lunch', lunch_started_at: lunchStartedAt })
      .eq('id', log.id)
      .eq('status', 'working')
      .select('id')
      .maybeSingle()
    if (error) { setClockError(`Could not start lunch: ${error.message}`); return }
    if (!data) {
      setClockError('The time session has already ended. Refresh the page to see the latest status.')
      return
    }
    setLunchStart(new Date(lunchStartedAt))
    setActiveLog(p => p ? { ...p, status: 'lunch', lunch_started_at: lunchStartedAt } : null)
  }, [resolveCurrentActiveLog])

  const handleEndLunch = useCallback(async () => {
    const active = activeLogRef.current
    if (!active) return
    const log = await resolveCurrentActiveLog(active)
    if (!log) return
    setClockError(null)
    const lunchStartedAt = log.lunch_started_at ?? lunchStartRef.current?.toISOString() ?? log.last_seen_at
    const lunchStartMs = lunchStartedAt ? new Date(lunchStartedAt).getTime() : Number.NaN
    const lunchDuration = Number.isFinite(lunchStartMs)
      ? Math.max(0, Math.round((Date.now() - lunchStartMs) / 60_000))
      : 0
    const { data, error } = await supabase.from('time_logs')
      .update({
        status: 'working',
        lunch_started_at: null,
        lunch_minutes: (log.lunch_minutes ?? 0) + lunchDuration,
      })
      .eq('id', log.id)
      .eq('status', 'lunch')
      .select('id')
      .maybeSingle()
    if (error) { setClockError(`Could not end lunch: ${error.message}`); return }
    if (!data) {
      setClockError('The time session has already ended. Refresh the page to see the latest status.')
      return
    }
    setLunchStart(null)
    setActiveLog(p => p
      ? { ...p, status: 'working', lunch_started_at: null, lunch_minutes: (log.lunch_minutes ?? 0) + lunchDuration }
      : null)
  }, [resolveCurrentActiveLog])

  return (
    <ClockContext.Provider value={{
      activeLog, dayMinutes, lunchStart,
      isCapturing, captureError, clockError,
      captureResumeRequired, captureResumeDeadline, handleResumeCapture,
      handleClockIn, handleClockOut, handleStartLunch, handleEndLunch,
    }}>
      {children}
    </ClockContext.Provider>
  )
}
