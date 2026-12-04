// @ts-nocheck -- reads source files via node:fs; @types/node is not a project dependency.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '../..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')

const migration = read('supabase/migrations/20261206100000_paid_signup_requires_payment.sql')
const provision = read('supabase/functions/provision-subscription/index.ts')
const webhook = read('supabase/functions/stripe-webhook/index.ts')

describe('paid sign-up requires payment', () => {
  it('allows a pending_payment status on users, sub_accounts and subscriptions', () => {
    expect(migration).toContain("check (status in ('active', 'suspended', 'pending_payment'))")
    expect(migration).toContain("check (status in ('active', 'trialing', 'cancelled', 'suspended', 'pending_payment'))")
    expect(migration).toContain("check (status in ('active', 'cancelled', 'trialing', 'pending_payment'))")
  })

  it('creates paid sign-ups locked and only invites free plans up front', () => {
    expect(provision).toContain("const initialStatus = isPaid ? PENDING_PAYMENT : 'active'")
    expect(provision).toContain("status:            isPaid ? PENDING_PAYMENT : 'active'")
    const freeBranch = provision.indexOf('if (!isPaid) {')
    const inviteCall = provision.indexOf('await sendFreeInviteAndNotify()')
    expect(freeBranch).toBeGreaterThan(-1)
    expect(inviteCall).toBeGreaterThan(freeBranch)
    // the helper is only defined, never called, outside the free branch
    expect(provision.split('sendFreeInviteAndNotify()').length - 1).toBe(2)
  })

  it('always collects a card at checkout, even for trials', () => {
    expect(provision).toContain("payment_method_collection: 'always'")
  })

  it('lets an unpaid email retry instead of blocking it forever', () => {
    expect(provision).toContain('existing.status === PENDING_PAYMENT')
    expect(provision).toContain('deletePendingSignup(admin, existing.sub_account)')
  })

  it('activates and invites only after Stripe confirms payment', () => {
    expect(webhook).toContain('const paid = isCheckoutPaid(session)')
    expect(webhook).toMatch(/if \(paid\) \{\s+const activateError = await activatePaidSignup/)
    expect(webhook).toContain("case 'checkout.session.async_payment_succeeded'")
  })

  it('cleans up abandoned or failed checkouts', () => {
    expect(webhook).toContain("case 'checkout.session.expired'")
    expect(webhook).toContain("case 'checkout.session.async_payment_failed'")
    expect(webhook).toContain('deletePendingSignup(admin, subAccount)')
  })
})
