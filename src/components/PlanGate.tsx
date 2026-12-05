import type { ReactNode } from 'react'
import { useWorkspacePlan, type PlanFeature } from '@/lib/planFeatures'
import { UpgradeNotice } from './UpgradeNotice'

interface Props {
  feature: PlanFeature
  description?: string
  children: ReactNode
}

/** Renders children when the workspace's plan includes the feature. */
export function PlanGate({ feature, description, children }: Props) {
  const { has, loading } = useWorkspacePlan()
  if (loading) return null
  if (!has(feature)) return <UpgradeNotice feature={feature} description={description} />
  return <>{children}</>
}
