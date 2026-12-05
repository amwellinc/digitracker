import Stripe from 'https://esm.sh/stripe@17?target=deno'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { buildCheckoutItems } from '../_shared/checkoutItems.ts'
import { clampUsers, resolvePlanPrice, seatsFor } from '../_shared/seatPricing.ts'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  })
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing authorization header' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user: authUser }, error: authError } = await callerClient.auth.getUser()
  if (authError || !authUser?.email) return json({ error: 'Invalid session' }, 401)

  let body: { plan?: string; billingCycle?: string; users?: number }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  if (!body.plan || !['basic', 'business', 'professional'].includes(body.plan)) {
    return json({ error: 'Select a valid paid plan.' }, 400)
  }

  const admin = createClient(supabaseUrl, serviceKey)
  const { data: caller, error: callerError } = await admin
    .from('users')
    .select('role, sub_account, status, email')
    .ilike('email', authUser.email)
    .maybeSingle()
  if (callerError) return json({ error: callerError.message }, 500)
  if (!caller || caller.role !== 'Admin' || caller.status !== 'active') {
    return json({ error: 'Only an active workspace Admin can manage billing.' }, 403)
  }

  const [{ data: account, error: accountError }, { data: subscription, error: subscriptionError },
    { data: plan, error: planError }, { data: settings, error: settingsError }] = await Promise.all([
    admin.from('sub_accounts')
      .select('code, company_name, admin_email, plan, stripe_customer_id')
      .eq('code', caller.sub_account).maybeSingle(),
    admin.from('subscriptions')
      .select('plan, status, billing_cycle')
      .eq('sub_account', caller.sub_account).maybeSingle(),
    admin.from('plan_configs')
      .select('id, name, price_monthly, price_annual, max_seats, included_users, extra_user_monthly, extra_user_annual')
      .eq('id', body.plan).eq('is_active', true).maybeSingle(),
    admin.from('stripe_settings')
      .select('stripe_secret_key, default_billing_cycle')
      .limit(1).maybeSingle(),
  ])
  const queryError = accountError ?? subscriptionError ?? planError ?? settingsError
  if (queryError) return json({ error: queryError.message }, 500)
  if (!account) return json({ error: 'Workspace not found.' }, 404)
  if (!plan) return json({ error: 'That plan is not currently available.' }, 400)
  if (account.stripe_customer_id
      && ((subscription && subscription.plan !== 'free' && subscription.status !== 'cancelled')
        || (account.plan !== 'free' && subscription?.status !== 'cancelled'))) {
    return json({ error: 'Use Manage Billing to change an existing paid subscription.' }, 409)
  }
  if (!settings?.stripe_secret_key) return json({ error: 'Online payment is not configured.' }, 503)

  const billingCycle = body.billingCycle === 'annual'
    ? 'annual'
    : body.billingCycle === 'monthly'
    ? 'monthly'
    : subscription?.billing_cycle === 'annual' || settings.default_billing_cycle === 'annual'
    ? 'annual'
    : 'monthly'
  const currency = 'USD'
  const { data: pricing, error: pricingError } = await admin
    .from('plan_currency_pricing')
    .select('price_monthly, price_annual, extra_user_monthly, extra_user_annual')
    .eq('plan_id', plan.id)
    .eq('currency_code', currency)
    .maybeSingle()
  if (pricingError) return json({ error: pricingError.message }, 500)

  const planPrice = resolvePlanPrice(plan, pricing, billingCycle)
  if (planPrice.base <= 0) return json({ error: 'The selected plan has no valid price.' }, 400)

  // Pay for at least everyone already in the workspace.
  const { count: activeUsers } = await admin
    .from('users').select('id', { count: 'exact', head: true })
    .eq('sub_account', account.code).eq('status', 'active')
  const requested = clampUsers(Number(body.users ?? activeUsers ?? 1))
  if ((activeUsers ?? 0) > requested) {
    return json({ error: `You have ${activeUsers} active users. Choose at least ${activeUsers} users, or suspend some first.` }, 400)
  }
  const seats = seatsFor(requested, planPrice.includedUsers)

  const stripe = new Stripe(settings.stripe_secret_key, { apiVersion: '2024-06-20' })
  let customerId = account.stripe_customer_id as string | null
  try {
    // A stored customer may belong to a different Stripe account (e.g. keys
    // were switched) or have been deleted; Stripe then rejects the checkout
    // with "No such customer". Verify it and start fresh if it's unusable.
    if (customerId && !(await customerIsUsable(stripe, customerId))) {
      console.warn(`create-checkout: stored customer for ${account.code} is not in this Stripe account; creating a new one`)
      customerId = null
    }
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: account.admin_email || authUser.email,
        name: account.company_name,
        metadata: { sub_account: account.code },
      })
      customerId = customer.id
      const { error: customerError } = await admin
        .from('sub_accounts')
        .update({ stripe_customer_id: customerId })
        .eq('code', account.code)
      if (customerError) return json({ error: customerError.message }, 500)
    }

    const appUrl = Deno.env.get('APP_URL') || 'https://digitracker-app.digi5y.co'
    const metadata = { sub_account: account.code, plan: plan.id, billing_cycle: billingCycle, flow: 'upgrade', seats: String(seats) }
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: account.code,
      metadata,
      line_items: buildCheckoutItems(plan.name, planPrice, seats, currency, billingCycle),
      payment_method_collection: 'always',
      subscription_data: { metadata },
      // Always return to the Subscription tab so the customer sees the
      // confirmation (the generic success_url setting opened Profile).
      success_url: `${appUrl}/#/settings?tab=subscription&checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/#/settings?tab=subscription&checkout=cancelled`,
    })
    if (!session.url) return json({ error: 'Stripe did not return a checkout URL.' }, 502)
    return json({ url: session.url })
  } catch (error) {
    console.error('create-checkout: Stripe checkout failed', error)
    return json({ error: error instanceof Error ? error.message : 'Failed to start Stripe checkout.' }, 502)
  }
})

async function customerIsUsable(stripe: Stripe, customerId: string): Promise<boolean> {
  try {
    const customer = await stripe.customers.retrieve(customerId)
    return !('deleted' in customer && customer.deleted)
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'resource_missing') return false
    throw err
  }
}
