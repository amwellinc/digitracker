import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useWorkspacePlan } from '@/lib/planFeatures'

interface Props {
  subAccount: string
}

function toList(text: string): string[] {
  return text.split(/[,\n]/).map(s => s.trim()).filter(Boolean)
}

/** Workspace Admin: idle timeout, AI app/website insights, keyword rules. */
export function ActivitySettingsPanel({ subAccount }: Props) {
  const [timeout, setTimeoutMinutes] = useState(5)
  const [aiOn, setAiOn] = useState(false)
  const [productive, setProductive] = useState('')
  const [unproductive, setUnproductive] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const { has } = useWorkspacePlan()
  const aiAllowed = has('ai_insights')

  useEffect(() => {
    void supabase.from('sub_accounts')
      .select('idle_timeout_minutes, ai_screenshot_insights, productive_keywords, unproductive_keywords')
      .eq('code', subAccount).maybeSingle()
      .then(({ data }) => {
        if (!data) return
        setTimeoutMinutes(data.idle_timeout_minutes ?? 5)
        setAiOn(Boolean(data.ai_screenshot_insights))
        setProductive((data.productive_keywords ?? []).join(', '))
        setUnproductive((data.unproductive_keywords ?? []).join(', '))
      })
  }, [subAccount])

  async function save() {
    setSaving(true)
    setMessage(null)
    const { error } = await supabase.rpc('update_activity_settings', {
      p_idle_timeout_minutes: timeout,
      p_ai_screenshot_insights: aiOn && aiAllowed,
      p_productive_keywords: toList(productive),
      p_unproductive_keywords: toList(unproductive),
    })
    setSaving(false)
    setMessage(error ? { ok: false, text: error.message } : { ok: true, text: 'Activity settings saved.' })
  }

  return (
    <section aria-labelledby="activity-settings" className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 id="activity-settings" className="text-base font-bold text-slate-900">Activity settings</h2>

      <label htmlFor="idle-timeout" className="mt-4 block text-sm font-semibold text-slate-700">Ask about idle time after</label>
      <div className="mt-1 flex items-center gap-2">
        <input id="idle-timeout" type="number" min={1} max={60} value={timeout}
          onChange={e => setTimeoutMinutes(Number(e.target.value))}
          className="w-20 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        <span className="text-sm text-slate-500">minutes without keyboard or mouse use</span>
      </div>

      <div className="mt-5 flex items-start gap-3">
        <input id="ai-insights" type="checkbox" checked={aiOn && aiAllowed} disabled={!aiAllowed} onChange={e => setAiOn(e.target.checked)}
          className="mt-1 h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500" />
        <label htmlFor="ai-insights" className="text-sm text-slate-700">
          <span className="font-semibold">AI app &amp; website insights</span>
          {!aiAllowed && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-700">Professional plan</span>}
          <span className="block text-slate-500">
            Each screenshot is sent to our AI provider (Anthropic) to label the app and website in use and whether it
            looks like work. Staff see a notice while this is on. Off by default — check your local privacy rules
            (e.g. PDPA) and tell your staff before turning it on.
          </span>
        </label>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="kw-productive" className="block text-sm font-semibold text-slate-700">Always productive</label>
          <textarea id="kw-productive" rows={2} value={productive} onChange={e => setProductive(e.target.value)}
            placeholder="e.g. figma, salesforce.com, xero"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        </div>
        <div>
          <label htmlFor="kw-unproductive" className="block text-sm font-semibold text-slate-700">Always unproductive</label>
          <textarea id="kw-unproductive" rows={2} value={unproductive} onChange={e => setUnproductive(e.target.value)}
            placeholder="e.g. netflix.com, tiktok.com"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-400">Comma-separated app names or website domains. These override the AI's guess.</p>

      <div className="mt-4 flex items-center gap-3">
        <button type="button" onClick={() => void save()} disabled={saving}
          className="rounded-lg bg-brand-gradient px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50">
          {saving ? 'Saving…' : 'Save settings'}
        </button>
        {message && (
          <span role="status" className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</span>
        )}
      </div>
    </section>
  )
}
