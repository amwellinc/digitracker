// Receives Stripe webhook events, verifies the signature, records every
// event into payment_transactions (idempotent on Stripe's event id), and
// keeps sub_accounts/subscriptions status in sync for lifecycle events.
//
// Deployed with --no-verify-jwt: Stripe's servers call this directly and
// cannot supply a Supabase session JWT. The Stripe signature check below
// IS the authentication boundary for this function.
import Stripe from 'https://esm.sh/stripe@17?target=deno'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { fromStripeAmount } from '../_shared/stripeAmount.ts'
import {
  PENDING_PAYMENT, activatePaidSignup, deletePendingSignup, isCheckoutPaid, sendUpgradeReceipt,
  type PaymentDetails,
} from '../_shared/paidSignup.ts'

// Supabase Edge Runtime: keeps the worker alive for work started after the
// response is sent. Stripe gives up (and marks the delivery failed) if the
// reply is slow, so emails must never block the 200.
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined

function runInBackground(task: () => Promise<void>): void {
  const promise = task().catch(err => console.error('stripe-webhook: background task failed', err))
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(promise)
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const signature = req.headers.get('stripe-signature')
  if (!signature) return json({ error: 'Missing stripe-signature header' }, 400)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const admin = createClient(supabaseUrl, serviceKey)

  const { data: settings, error: settingsErr } = await admin
    .from('stripe_settings')
    .select('stripe_secret_key, stripe_webhook_secret')
    .limit(1)
    .maybeSingle()

  if (settingsErr || !settings?.stripe_secret_key || !settings?.stripe_webhook_secret) {
    console.error('stripe-webhook: Stripe is not configured in stripe_settings')
    return json({ error: 'Stripe is not configured' }, 500)
  }

  const stripe = new Stripe(settings.stripe_secret_key, { apiVersion: '2024-06-20' })

  const rawBody = await req.text()
  let event: Stripe.Event
  try {
    // constructEventAsync (not constructEvent) — Deno's crypto API is async-only.
    event = await stripe.webhooks.constructEventAsync(rawBody, signature, settings.stripe_webhook_secret)
  } catch (err) {
    console.error('stripe-webhook: signature verification failed', err)
    return json({ error: 'Invalid signature' }, 400)
  }

  // Idempotency: Stripe redelivers events on any non-2xx response or timeout.
  // A unique constraint on stripe_event_id makes re-processing a no-op.
  const alreadySeen = await admin
    .from('payment_transactions')
    .select('id')
    .eq('stripe_event_id', event.id)
    .maybeSingle()
  if (alreadySeen.error) return json({ error: alreadySeen.error.message }, 500)
  if (alreadySeen.data) return json({ received: true, duplicate: true })

  async function resolveSubAccount(stripeCustomerId: string | null): Promise<string | null> {
    if (!stripeCustomerId) return null
    const { data } = await admin
      .from('sub_accounts')
      .select('code')
      .eq('stripe_customer_id', stripeCustomerId)
      .maybeSingle()
    return data?.code ?? null
  }

  async function syncSubscription(subscription: Stripe.Subscription, subAccountCode: string): Promise<string | null> {
    const [{ data: account, error: accountError }, { data: current, error: currentError }] = await Promise.all([
      admin.from('sub_accounts')
        .select('code, company_name, plan, seats, status')
        .eq('code', subAccountCode).maybeSingle(),
      admin.from('subscriptions')
        .select('plan, seats, status, billing_cycle')
        .eq('sub_account', subAccountCode).maybeSingle(),
    ])
    if (accountError) return accountError.message
    if (currentError) return currentError.message
    if (!account) return `No sub-account found for Stripe subscription ${subscription.id}.`

    const metadataPlan = subscription.metadata.plan
    const plan = ['free', 'basic', 'business', 'professional'].includes(metadataPlan)
      ? metadataPlan
      : current?.plan ?? account.plan
    const metadataCycle = subscription.metadata.billing_cycle
    const billingCycle = metadataCycle === 'annual' || metadataCycle === 'monthly'
      ? metadataCycle
      : current?.billing_cycle ?? 'monthly'
    const { data: planConfig, error: planConfigError } = await admin
      .from('plan_configs')
      .select('max_seats, included_users')
      .eq('id', plan)
      .maybeSingle()
    if (planConfigError) return planConfigError.message

    // A sign-up awaiting payment stays locked until Stripe reports the
    // subscription as active/trialing (e.g. not while it is 'incomplete').
    const isLive = subscription.status === 'trialing' || subscription.status === 'active'
    const awaitingPayment = account.status === PENDING_PAYMENT && !isLive
    const status = awaitingPayment
      ? PENDING_PAYMENT
      : subscription.status === 'trialing'
      ? 'trialing'
      : subscription.status === 'active'
      ? 'active'
      : subscription.status === 'canceled'
      ? 'cancelled'
      : current?.status ?? 'active'
    const stripeCustomerId = typeof subscription.customer === 'string'
      ? subscription.customer
      : subscription.customer.id
    const billingDate = subscription.current_period_end
      ? new Date(subscription.current_period_end * 1000).toISOString()
      : null
    // Seats = what the customer paid for (checkout / update-seats store it on
    // the subscription metadata), never less than the plan's included users.
    const paidSeats = Number(subscription.metadata.seats)
    const seats = Number.isFinite(paidSeats) && paidSeats > 0
      ? Math.max(paidSeats, planConfig?.included_users ?? 0)
      : current?.seats ?? account.seats ?? planConfig?.included_users ?? planConfig?.max_seats

    const { error: accountUpdateError } = await admin.from('sub_accounts')
      .update({
        stripe_customer_id: stripeCustomerId,
        status: status === 'cancelled' || status === PENDING_PAYMENT ? status : 'active',
        ...(metadataPlan ? { plan, seats } : { seats }),
      })
      .eq('code', subAccountCode)
    if (accountUpdateError) return accountUpdateError.message

    const { error: subscriptionUpdateError } = await admin.from('subscriptions').upsert({
      sub_account: subAccountCode,
      plan,
      seats,
      status,
      billing_cycle: billingCycle,
      billing_date: billingDate,
      company_name: account.company_name,
    }, { onConflict: 'sub_account' })
    return subscriptionUpdateError?.message ?? null
  }

  async function paymentDetails(
    session: Stripe.Checkout.Session,
    subscription: Stripe.Subscription | null,
  ): Promise<PaymentDetails> {
    const cycle = session.metadata?.billing_cycle === 'annual' ? 'annual' : 'monthly'
    const nextUnix = subscription?.trial_end ?? subscription?.current_period_end ?? null
    let receiptUrl: string | null = null
    let receiptNumber: string | null = null
    const invoiceId = typeof session.invoice === 'string' ? session.invoice : session.invoice?.id ?? null
    if (invoiceId) {
      try {
        const invoice = await stripe.invoices.retrieve(invoiceId)
        receiptUrl = invoice.hosted_invoice_url ?? null
        receiptNumber = invoice.number ?? null
      } catch (err) {
        console.error('stripe-webhook: could not load invoice for receipt', err)
      }
    }
    return {
      amount: fromStripeAmount(session.amount_total, session.currency),
      currency: session.currency,
      billingCycle: cycle,
      nextBillingDate: nextUnix ? new Date(nextUnix * 1000).toISOString() : null,
      receiptUrl,
      receiptNumber,
    }
  }

  async function recordTransaction(row: {
    sub_account: string | null
    stripe_customer_id: string | null
    stripe_invoice_id: string | null
    status: 'succeeded' | 'failed' | 'pending' | 'refunded'
    amount: number | null
    currency: string | null
    plan?: string | null
    billing_cycle?: string | null
    failure_reason?: string | null
  }): Promise<string | null> {
    const { error } = await admin.from('payment_transactions').insert({
      stripe_event_id: event.id,
      event_type: event.type,
      raw_event: event as unknown as Record<string, unknown>,
      ...row,
    })
    // 23505 = unique_violation. Two near-simultaneous Stripe redeliveries can
    // both pass the earlier "already seen?" check — the unique constraint on
    // stripe_event_id is the real guarantee; losing this race is expected and
    // means the event is already recorded, not a real failure.
    return error && error.code !== '23505' ? error.message : null
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object as Stripe.Checkout.Session
      const paid = isCheckoutPaid(session)
      const subAccount = session.client_reference_id ?? null
      const customerId = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null
      const subscriptionId = typeof session.subscription === 'string'
        ? session.subscription
        : session.subscription?.id ?? null

      let followUp: (() => Promise<void>) | null = null
      if (subAccount && customerId) {
        let stripeSubscription: Stripe.Subscription | null = null
        if (subscriptionId) {
          stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId)
          const syncError = await syncSubscription(stripeSubscription, subAccount)
          if (syncError) return json({ error: syncError }, 500)
        } else if (paid) {
          const { error: accountUpdateError } = await admin.from('sub_accounts')
            .update({ stripe_customer_id: customerId, status: 'active' })
            .eq('code', subAccount)
          if (accountUpdateError) return json({ error: accountUpdateError.message }, 500)
        }

        // Unlock the account and send the invite — only once Stripe has the money
        // (or, for a trial, a card on file).
        if (paid) {
          const payment = await paymentDetails(session, stripeSubscription)
          const activation = await activatePaidSignup(admin, subAccount, payment)
          if (activation.error) return json({ error: activation.error }, 500)
          // New sign-up -> welcome + receipt (from activation). Existing
          // workspace paying for a plan (upgrade) -> receipt only.
          followUp = activation.followUp
            ?? (session.metadata?.flow === 'upgrade'
              ? () => sendUpgradeReceipt(admin, subAccount, payment)
              : null)
        }
      }

      const transactionError = await recordTransaction({
        sub_account: subAccount,
        stripe_customer_id: customerId,
        stripe_invoice_id: null,
        status: paid ? 'succeeded' : 'pending',
        amount: fromStripeAmount(session.amount_total, session.currency),
        currency: session.currency,
      })
      if (transactionError) return json({ error: transactionError }, 500)
      if (followUp) runInBackground(followUp)
      break
    }

    case 'invoice.payment_succeeded': {
      const invoice = event.data.object as Stripe.Invoice
      const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? null
      const subAccount = await resolveSubAccount(customerId)

      const transactionError = await recordTransaction({
        sub_account: subAccount,
        stripe_customer_id: customerId,
        stripe_invoice_id: invoice.id,
        status: 'succeeded',
        amount: fromStripeAmount(invoice.amount_paid, invoice.currency),
        currency: invoice.currency,
      })
      if (transactionError) return json({ error: transactionError }, 500)
      break
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice
      const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? null
      const subAccount = await resolveSubAccount(customerId)

      const transactionError = await recordTransaction({
        sub_account: subAccount,
        stripe_customer_id: customerId,
        stripe_invoice_id: invoice.id,
        status: 'failed',
        amount: fromStripeAmount(invoice.amount_due, invoice.currency),
        currency: invoice.currency,
        failure_reason: invoice.last_finalization_error?.message ?? 'Payment failed',
      })
      if (transactionError) return json({ error: transactionError }, 500)
      break
    }

    case 'customer.subscription.updated': {
      const sub = event.data.object as Stripe.Subscription
      const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id ?? null
      const subAccount = sub.metadata.sub_account ?? await resolveSubAccount(customerId)

      if (subAccount) {
        const syncError = await syncSubscription(sub, subAccount)
        if (syncError) return json({ error: syncError }, 500)
      }

      const transactionError = await recordTransaction({
        sub_account: subAccount,
        stripe_customer_id: customerId,
        stripe_invoice_id: null,
        status: 'succeeded',
        amount: null,
        currency: null,
      })
      if (transactionError) return json({ error: transactionError }, 500)
      break
    }

    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription
      const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id ?? null
      const subAccount = await resolveSubAccount(customerId)

      if (subAccount) {
        const syncError = await syncSubscription(sub, subAccount)
        if (syncError) return json({ error: syncError }, 500)
      }

      const transactionError = await recordTransaction({
        sub_account: subAccount,
        stripe_customer_id: customerId,
        stripe_invoice_id: null,
        status: 'succeeded',
        amount: null,
        currency: null,
      })
      if (transactionError) return json({ error: transactionError }, 500)
      break
    }

    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed': {
      // Abandoned or failed checkout: remove the locked sign-up so the email
      // can be used again. Never touches an account that was activated.
      const session = event.data.object as Stripe.Checkout.Session
      const subAccount = session.client_reference_id ?? null
      const customerId = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null
      if (subAccount) {
        const cleanupError = await deletePendingSignup(admin, subAccount)
        if (cleanupError) return json({ error: cleanupError }, 500)
      }
      // The pending sub-account may have just been deleted, so don't FK to it;
      // the code is still in raw_event (client_reference_id).
      const transactionError = await recordTransaction({
        sub_account: null,
        stripe_customer_id: customerId,
        stripe_invoice_id: null,
        status: 'failed',
        amount: fromStripeAmount(session.amount_total, session.currency),
        currency: session.currency,
        failure_reason: event.type === 'checkout.session.expired' ? 'Checkout abandoned' : 'Payment failed',
      })
      if (transactionError) return json({ error: transactionError }, 500)
      break
    }

    default:
      // Record anything else too, so nothing Stripe sends is silently dropped —
      // just without special handling beyond the audit trail.
      const transactionError = await recordTransaction({
        sub_account: null,
        stripe_customer_id: null,
        stripe_invoice_id: null,
        status: 'pending',
        amount: null,
        currency: null,
      })
      if (transactionError) return json({ error: transactionError }, 500)
  }

  return json({ received: true })
})
