import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { useClockContext } from '@/features/time-tracking/ClockContext'
import { useActivityTracker, type PendingIdle, type TrackerStatus } from './useActivityTracker'
import { useWorkspacePlan } from '@/lib/planFeatures'

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

interface StatusNoticeProps {
  status: TrackerStatus
  onEnable: () => void
}

/** Explains what's needed for activity % while the employee is working. */
export function ActivityStatusNotice({ status, onEnable }: StatusNoticeProps) {
  if (status === 'needs-permission') {
    return (
      <div role="status" className="mb-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900 flex flex-wrap items-center gap-3">
        <span className="flex-1 min-w-[14rem]">
          <strong>Turn on activity detection.</strong> Your workspace measures active vs. idle time on this computer
          (keyboard and mouse use, screen lock — never what you type).
        </span>
        <button
          type="button"
          onClick={onEnable}
          className="rounded-lg bg-brand-gradient px-4 py-2 text-white font-semibold hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
        >
          Turn on
        </button>
      </div>
    )
  }
  if (status === 'denied') {
    return (
      <div role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Activity detection is blocked in this browser. Click the lock icon in the address bar, set
        <strong> “Device use”</strong> to Allow, then reload the page.
      </div>
    )
  }
  if (status === 'unsupported') {
    return (
      <div role="status" className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
        Activity % needs Google Chrome or Microsoft Edge. Time and screenshots are still recorded in this browser.
      </div>
    )
  }
  return null
}

interface IdlePromptProps {
  idle: PendingIdle
  onAnswer: (decision: 'worked' | 'break', note?: string) => Promise<void>
}

/** "You were away for N minutes — was this work?" */
export function IdlePrompt({ idle, onAnswer }: IdlePromptProps) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function answer(decision: 'worked' | 'break') {
    setBusy(true)
    setError(null)
    try {
      await onAnswer(decision, decision === 'worked' ? note.trim() || undefined : undefined)
      setNote('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your answer.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" role="dialog" aria-modal="true" aria-labelledby="idle-prompt-title">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <h2 id="idle-prompt-title" className="text-lg font-bold text-slate-900">
          You were away for {idle.minutes} min
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          No keyboard or mouse use from {fmtTime(idle.startedAt)} to {fmtTime(idle.endedAt)}. Was this work time?
        </p>
        <label htmlFor="idle-note" className="mt-4 block text-xs font-semibold text-slate-500">
          What were you doing? (optional — e.g. phone call, meeting, reading)
        </label>
        <input
          id="idle-note"
          value={note}
          onChange={e => setNote(e.target.value)}
          maxLength={300}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('worked')}
            className="flex-1 rounded-lg bg-brand-gradient px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            Yes, I was working
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('break')}
            className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            No, it was a break
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-400">Your manager sees your answer.</p>
      </div>
    </div>
  )
}

/** Mounted once in the app layout: runs tracking and shows its UI. */
export function ActivityTracker() {
  const { user } = useAuth()
  const { activeLog } = useClockContext()
  const { has } = useWorkspacePlan()
  const { status, pending, requestPermission, resolveIdle } = useActivityTracker(has('activity') ? activeLog : null, user?.id ?? null)
  const next = pending[0]
  const [aiInsightsOn, setAiInsightsOn] = useState(false)

  useEffect(() => {
    if (!user?.sub_account) return
    void supabase.from('sub_accounts').select('ai_screenshot_insights').eq('code', user.sub_account).maybeSingle()
      .then(({ data }) => setAiInsightsOn(Boolean(data?.ai_screenshot_insights)))
  }, [user?.sub_account])

  return (
    <>
      <ActivityStatusNotice status={status} onEnable={() => void requestPermission()} />
      {aiInsightsOn && activeLog?.status === 'working' && (
        <p role="note" className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs text-slate-500">
          Your workspace uses AI to label the app or website shown in each screenshot (for example “Google Docs” or
          “YouTube”) for activity reports.
        </p>
      )}
      {next && <IdlePrompt idle={next} onAnswer={(d, n) => resolveIdle(next.id, d, n)} />}
    </>
  )
}
