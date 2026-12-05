import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'

// Feature keys match plan_configs.feature_keys (enforced server-side by
// plan_has_feature). The UI uses them to hide or explain locked features.
export type PlanFeature =
  | 'activity' | 'roster' | 'attendance_alerts' | 'reports'
  | 'payroll' | 'branding' | 'crm' | 'ai_insights'

/** Cheapest plan that includes each feature, for upgrade messages. */
export const FEATURE_MIN_PLAN: Record<PlanFeature, 'Starter' | 'Business' | 'Professional'> = {
  activity: 'Starter',
  roster: 'Starter',
  attendance_alerts: 'Business',
  reports: 'Business',
  payroll: 'Business',
  branding: 'Business',
  crm: 'Business',
  ai_insights: 'Professional',
}

export const FEATURE_LABEL: Record<PlanFeature, string> = {
  activity: 'Activity % and idle check-ins',
  roster: 'Shift rostering',
  attendance_alerts: 'Late and no-show alerts',
  reports: 'Reports',
  payroll: 'Payroll and payslips',
  branding: 'Custom logo and branding',
  crm: 'DIGI5Y CRM integration',
  ai_insights: 'AI app & website insights',
}

export interface WorkspacePlan {
  plan: string
  effectivePlan: string
  features: PlanFeature[]
  retentionDays: number
  seats: number
  overrideUntil: string | null
}

const cache = new Map<string, WorkspacePlan>()

export function hasFeature(plan: WorkspacePlan | null, feature: PlanFeature): boolean {
  return plan?.features.includes(feature) ?? false
}

/** The signed-in workspace's plan and features. Super-Admins get everything. */
export function useWorkspacePlan(): { plan: WorkspacePlan | null; loading: boolean; has: (f: PlanFeature) => boolean } {
  const { user, isSuperAdmin, visitingAccount } = useAuth()
  const key = user?.sub_account ?? ''
  const [plan, setPlan] = useState<WorkspacePlan | null>(() => cache.get(key) ?? null)
  const [loading, setLoading] = useState(!cache.has(key))

  useEffect(() => {
    if (!key) return
    if (cache.has(key)) { setPlan(cache.get(key)!); setLoading(false); return }
    let cancelled = false
    void supabase.rpc('my_plan').then(({ data }) => {
      if (cancelled) return
      if (data) {
        const d = data as Record<string, unknown>
        const value: WorkspacePlan = {
          plan: String(d.plan ?? 'free'),
          effectivePlan: String(d.effective_plan ?? 'free'),
          features: (d.features as PlanFeature[] | null) ?? [],
          retentionDays: Number(d.retention_days ?? 7),
          seats: Number(d.seats ?? 5),
          overrideUntil: (d.override_until as string | null) ?? null,
        }
        cache.set(key, value)
        setPlan(value)
      }
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [key])

  const everything = isSuperAdmin && !visitingAccount
  return { plan, loading, has: (f: PlanFeature) => everything || hasFeature(plan, f) }
}

/** Clears the cache after a plan change so the next read is fresh. */
export function resetWorkspacePlanCache(): void {
  cache.clear()
}
