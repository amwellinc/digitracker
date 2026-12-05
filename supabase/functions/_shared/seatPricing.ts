// Base + per-user pricing, shared by the app (sign-up, Subscription tab) and
// the billing edge functions so the price shown is always the price charged.
// Pure: no Deno or browser imports.

export type BillingCycle = 'monthly' | 'annual'

export const MAX_SELF_SERVE_USERS = 200

export interface PlanPriceSource {
  price_monthly: number
  price_annual: number
  extra_user_monthly?: number | null
  extra_user_annual?: number | null
  included_users?: number | null
}

export interface PlanPrice {
  /** Base price for the cycle (per month, or per year for annual). */
  base: number
  /** Price of each user beyond the included ones, for the same cycle. */
  extraPerUser: number
  includedUsers: number
}

/** Currency-specific row wins over the plan's USD defaults. */
export function resolvePlanPrice(
  plan: PlanPriceSource,
  currencyRow: PlanPriceSource | null | undefined,
  cycle: BillingCycle,
): PlanPrice {
  const src = currencyRow ?? plan
  const annual = cycle === 'annual'
  return {
    base: Number(annual ? src.price_annual : src.price_monthly) || 0,
    extraPerUser: Number(annual ? src.extra_user_annual : src.extra_user_monthly) || 0,
    includedUsers: Number(plan.included_users) || 0,
  }
}

/** Whole users between 1 and the self-serve maximum. */
export function clampUsers(users: number, max = MAX_SELF_SERVE_USERS): number {
  if (!Number.isFinite(users)) return 1
  return Math.min(max, Math.max(1, Math.ceil(users)))
}

export function billedExtraUsers(users: number, includedUsers: number): number {
  return Math.max(0, clampUsers(users) - includedUsers)
}

/** Seats the workspace gets: at least the included users. */
export function seatsFor(users: number, includedUsers: number): number {
  return Math.max(clampUsers(users), includedUsers)
}

export function totalPrice(price: PlanPrice, users: number): number {
  const total = price.base + price.extraPerUser * billedExtraUsers(users, price.includedUsers)
  return Math.round(total * 100) / 100
}
