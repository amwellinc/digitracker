import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { FEATURE_LABEL, type PlanFeature } from '@/lib/planFeatures'

interface PlanRow {
  id: string
  name: string
  included_users: number
  max_seats: number
  extra_user_monthly: number
  extra_user_annual: number
  retention_days: number
  feature_keys: string[]
  sort_order: number
}

interface CurrencyRow {
  plan_id: string
  currency_code: string
  extra_user_monthly: number
  extra_user_annual: number
}

const FEATURES = Object.keys(FEATURE_LABEL) as PlanFeature[]
const num = (v: string) => (v.trim() === '' ? 0 : Number(v))
const inputCls = 'w-20 rounded-md border border-gray-300 px-2 py-1 text-right text-sm focus:outline-none focus:ring-2 focus:ring-violet-500'

/** Super-Admin: users included, per-user prices, screenshot history and features per plan. */
export function PlanSeatsFeaturesEditor() {
  const [plans, setPlans] = useState<PlanRow[]>([])
  const [currencyRows, setCurrencyRows] = useState<CurrencyRow[]>([])
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    void Promise.all([
      supabase.from('plan_configs')
        .select('id, name, included_users, max_seats, extra_user_monthly, extra_user_annual, retention_days, feature_keys, sort_order')
        .order('sort_order'),
      supabase.from('plan_currency_pricing').select('plan_id, currency_code, extra_user_monthly, extra_user_annual')
        .order('currency_code'),
    ]).then(([p, c]) => {
      setPlans((p.data ?? []) as PlanRow[])
      setCurrencyRows((c.data ?? []) as CurrencyRow[])
    })
  }, [])

  const patch = (id: string, change: Partial<PlanRow>) =>
    setPlans(prev => prev.map(p => (p.id === id ? { ...p, ...change } : p)))
  const toggle = (id: string, feature: PlanFeature) =>
    setPlans(prev => prev.map(p => p.id !== id ? p : {
      ...p,
      feature_keys: p.feature_keys.includes(feature) ? p.feature_keys.filter(f => f !== feature) : [...p.feature_keys, feature],
    }))
  const patchCurrency = (planId: string, code: string, change: Partial<CurrencyRow>) =>
    setCurrencyRows(prev => prev.map(r => (r.plan_id === planId && r.currency_code === code ? { ...r, ...change } : r)))

  async function save() {
    setSaving(true)
    setMessage(null)
    for (const p of plans) {
      const { error } = await supabase.from('plan_configs').update({
        included_users: p.included_users, max_seats: p.max_seats,
        extra_user_monthly: p.extra_user_monthly, extra_user_annual: p.extra_user_annual,
        retention_days: p.retention_days, feature_keys: p.feature_keys, updated_at: new Date().toISOString(),
      }).eq('id', p.id)
      if (error) { setSaving(false); setMessage({ ok: false, text: `${p.name}: ${error.message}` }); return }
    }
    for (const r of currencyRows) {
      const { error } = await supabase.from('plan_currency_pricing').update({
        extra_user_monthly: r.extra_user_monthly, extra_user_annual: r.extra_user_annual, updated_at: new Date().toISOString(),
      }).eq('plan_id', r.plan_id).eq('currency_code', r.currency_code)
      if (error) { setSaving(false); setMessage({ ok: false, text: `${r.currency_code}: ${error.message}` }); return }
    }
    setSaving(false)
    setMessage({ ok: true, text: 'Saved. New prices apply to new checkouts; features apply immediately.' })
  }

  const paidPlans = plans.filter(p => p.id !== 'free')
  const codes = [...new Set(currencyRows.map(r => r.currency_code))]

  return (
    <section aria-labelledby="seats-features" className="mt-8">
      <h3 id="seats-features" className="text-base font-semibold text-gray-900">Users, per-user pricing &amp; features</h3>
      <p className="mb-3 text-sm text-gray-500">
        Paid plans charge the base price for the included users, plus the per-user price for each extra user. Annual per-user prices are per year.
      </p>

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600">
            <tr>
              <th className="px-3 py-2 text-left">Plan</th>
              <th className="px-3 py-2 text-right">Included users</th>
              <th className="px-3 py-2 text-right">Max users</th>
              <th className="px-3 py-2 text-right">USD / extra user / mo</th>
              <th className="px-3 py-2 text-right">USD / extra user / yr</th>
              <th className="px-3 py-2 text-right">Screenshot history (days)</th>
              <th className="px-3 py-2 text-left">Features</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {plans.map(p => (
              <tr key={p.id} className="align-top">
                <th scope="row" className="px-3 py-2 text-left font-semibold text-gray-800">{p.name}</th>
                <td className="px-3 py-2 text-right"><input aria-label={`${p.name} included users`} className={inputCls} type="number" min={0} value={p.included_users} onChange={e => patch(p.id, { included_users: num(e.target.value) })} /></td>
                <td className="px-3 py-2 text-right"><input aria-label={`${p.name} max users`} className={inputCls} type="number" min={1} value={p.max_seats} onChange={e => patch(p.id, { max_seats: num(e.target.value) })} /></td>
                <td className="px-3 py-2 text-right"><input aria-label={`${p.name} extra user monthly`} className={inputCls} type="number" min={0} step="0.01" value={p.extra_user_monthly} onChange={e => patch(p.id, { extra_user_monthly: num(e.target.value) })} /></td>
                <td className="px-3 py-2 text-right"><input aria-label={`${p.name} extra user annual`} className={inputCls} type="number" min={0} step="0.01" value={p.extra_user_annual} onChange={e => patch(p.id, { extra_user_annual: num(e.target.value) })} /></td>
                <td className="px-3 py-2 text-right"><input aria-label={`${p.name} screenshot history`} className={inputCls} type="number" min={1} value={p.retention_days} onChange={e => patch(p.id, { retention_days: num(e.target.value) })} /></td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {FEATURES.map(f => (
                      <label key={f} className="flex items-center gap-1 text-xs text-gray-600">
                        <input type="checkbox" checked={p.feature_keys.includes(f)} onChange={() => toggle(p.id, f)} />
                        {FEATURE_LABEL[f]}
                      </label>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {codes.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs text-gray-600">
              <tr>
                <th className="px-3 py-2 text-left">Currency — price per extra user</th>
                {paidPlans.map(p => <th key={p.id} className="px-3 py-2 text-right">{p.name} /mo · /yr</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {codes.map(code => (
                <tr key={code}>
                  <th scope="row" className="px-3 py-2 text-left font-semibold text-gray-800">{code}</th>
                  {paidPlans.map(p => {
                    const row = currencyRows.find(r => r.plan_id === p.id && r.currency_code === code)
                    if (!row) return <td key={p.id} className="px-3 py-2 text-right text-gray-300">—</td>
                    return (
                      <td key={p.id} className="px-3 py-2 text-right whitespace-nowrap">
                        <input aria-label={`${code} ${p.name} extra user monthly`} className={inputCls} type="number" min={0} step="0.01" value={row.extra_user_monthly}
                          onChange={e => patchCurrency(p.id, code, { extra_user_monthly: num(e.target.value) })} />
                        {' '}
                        <input aria-label={`${code} ${p.name} extra user annual`} className={inputCls} type="number" min={0} step="0.01" value={row.extra_user_annual}
                          onChange={e => patchCurrency(p.id, code, { extra_user_annual: num(e.target.value) })} />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={() => void save()} disabled={saving}
          className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">
          {saving ? 'Saving…' : 'Save users, pricing & features'}
        </button>
        {message && <span role="status" className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</span>}
      </div>
    </section>
  )
}
