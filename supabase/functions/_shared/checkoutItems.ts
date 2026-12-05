// Stripe Checkout line items for base + per-user pricing. Pure (no Deno
// imports) so it can be unit-tested.
import { billedExtraUsers, type BillingCycle, type PlanPrice } from './seatPricing.ts'
import { toStripeAmount } from './stripeAmount.ts'

export const EXTRA_USERS_PRODUCT_PREFIX = 'DIGITRACKER — additional users'

export interface CheckoutLineItem {
  price_data: {
    currency: string
    product_data: { name: string; description?: string }
    unit_amount: number
    recurring: { interval: 'month' | 'year' }
  }
  quantity: number
}

export function extraUsersProductName(planName: string): string {
  return `${EXTRA_USERS_PRODUCT_PREFIX} (${planName})`
}

export function buildCheckoutItems(
  planName: string,
  price: PlanPrice,
  users: number,
  currency: string,
  cycle: BillingCycle,
): CheckoutLineItem[] {
  const interval = cycle === 'annual' ? 'year' : 'month'
  const cur = currency.toLowerCase()
  const items: CheckoutLineItem[] = [{
    price_data: {
      currency: cur,
      product_data: {
        name: `DIGITRACKER — ${planName} (${cycle === 'annual' ? 'Annual' : 'Monthly'})`,
        description: `Includes ${price.includedUsers} users`,
      },
      unit_amount: toStripeAmount(price.base, currency),
      recurring: { interval },
    },
    quantity: 1,
  }]
  const extra = billedExtraUsers(users, price.includedUsers)
  if (extra > 0 && price.extraPerUser > 0) {
    items.push({
      price_data: {
        currency: cur,
        product_data: { name: extraUsersProductName(planName) },
        unit_amount: toStripeAmount(price.extraPerUser, currency),
        recurring: { interval },
      },
      quantity: extra,
    })
  }
  return items
}
