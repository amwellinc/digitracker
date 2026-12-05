import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { FEATURE_LABEL, FEATURE_MIN_PLAN, type PlanFeature } from '@/lib/planFeatures'

interface Props {
  feature: PlanFeature
  /** Short reason the feature helps, shown under the title. */
  description?: string
  compact?: boolean
}

/** Explains that a feature needs a higher plan; Admins get an upgrade link. */
export function UpgradeNotice({ feature, description, compact = false }: Props) {
  const { user } = useAuth()
  const plan = FEATURE_MIN_PLAN[feature]
  const isAdmin = user?.role === 'Admin'
  return (
    <div role="note" className={`rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white ${compact ? 'p-4' : 'p-6'}`}>
      <p className="text-xs font-bold uppercase tracking-wide text-violet-600">{plan} plan</p>
      <p className={`mt-1 font-bold text-slate-900 ${compact ? 'text-sm' : 'text-lg'}`}>{FEATURE_LABEL[feature]} is on the {plan} plan</p>
      {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      {isAdmin ? (
        <Link to="/settings?tab=subscription"
          className="mt-3 inline-flex rounded-lg bg-brand-gradient px-4 py-2 text-sm font-semibold text-white hover:opacity-95">
          See plans &amp; upgrade →
        </Link>
      ) : (
        <p className="mt-2 text-sm text-slate-500">Ask your Admin to upgrade to use this.</p>
      )}
    </div>
  )
}
