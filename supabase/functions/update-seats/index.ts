// Lets a workspace Admin change how many users they pay for on an existing
// paid subscription. Updates (or adds / removes) the "additional users" item
// on the Stripe subscription with proration, then records the new seat count.
import Stripe from 'https://esm.sh/stripe@17?target=deno'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { EXTRA_USERS_PRODUCT_PREFIX, extraUsersProductName } from '../_shared/checkoutItems.ts'
import { clampUsers, resolvePlanPrice, seatsFor } from '../_shared/seatPricing.ts'
import { toStripeAmount } from '../_shared/stripeAmount.ts'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } })
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing authorization header' }, 401)
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const callerClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user: authUser } } = await callerClient.auth.getUser()
  if (!authUser?.email) return json({ error: 'Invalid session' }, 401)

  let body: { users?: number }
  try { body = await req.json() } catch { return json({ error: 'Invalid JSON body' }, 400) }

  const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: caller } = await admin
    .from('users').select('role, status, sub_account').ilike('email', authUser.email).maybeSingle()
  if (!caller || caller.role !== 'Admin' || caller.status !== 'active') {
    return json({ error: 'Only an active workspace Admin can change the number of users.' }, 403)
  }

  const [{ data: account }, { data: settings }] = await Promise.all([
    admin.from('sub_accounts').select('code, plan, stripe_customer_id').eq('code', caller.sub_account).maybeSingle(),
    admin.from('stripe_settings').select('stripe_secret_key').limit(1).maybeSingle(),
  ])
  if (!account || account.plan === 'free' || !account.stripe_customer_id) {
    return json({ error: 'Changing users is for paid plans. Choose a plan first.' }, 400)
  }
  if (!settings?.stripe_secret_key) return json({ error: 'Online payment is not configured.' }, 503)

  const { count: activeUsers } = await admin
    .from('users').select('id', { count: 'exact', head: true })
    .eq('sub_account', account.code).eq('status', 'active')
  const users = clampUsers(Number(body.users))
  if ((activeUsers ?? 0) > users) {
    return json({ error: `You have ${activeUsers} active users. Choose at least ${activeUsers}, or suspend some first.` }, 400)
  }

  const stripe = new Stripe(settings.stripe_secret_key, { apiVersion: '2024-06-20' })
  try {
    const list = await stripe.subscriptions.list({ customer: account.stripe_customer_id, status: 'all', limit: 10 })
    const subscription = list.data.find(s => s.status === 'active' || s.status === 'trialing')
    if (!subscription) return json({ error: 'No active subscription found. Use Manage Billing or contact support.' }, 404)
    if (!subscription.metadata.seats) {
      return json({ error: 'Your workspace is on our previous pricing. Contact DIGI5Y support to change your number of users.' }, 409)
    }

    const { data: plan } = await admin.from('plan_configs')
      .select('id, name, price_monthly, price_annual, included_users, extra_user_monthly, extra_user_annual')
      .eq('id', account.plan).maybeSingle()
    if (!plan) return json({ error: 'Plan not found.' }, 404)
    const currency = subscription.currency.toUpperCase()
    const { data: currencyRow } = await admin.from('plan_currency_pricing')
      .select('price_monthly, price_annual, extra_user_monthly, extra_user_annual')
      .eq('plan_id', plan.id).eq('currency_code', currency).maybeSingle()
    const firstItem = subscription.items.data[0]
    const cycle = firstItem?.price.recurring?.interval === 'year' ? 'annual' : 'monthly'
    const price = resolvePlanPrice(plan, currency === 'USD' ? null : currencyRow, cycle)
    const seats = seatsFor(users, price.includedUsers)
    const extra = seats - price.includedUsers

    let extraItem: Stripe.SubscriptionItem | undefined
    for (const item of subscription.items.data) {
      const productId = typeof item.price.product === 'string' ? item.price.product : item.price.product.id
      const product = await stripe.products.retrieve(productId)
      if (product.name.startsWith(EXTRA_USERS_PRODUCT_PREFIX)) { extraItem = item; break }
    }

    if (extra > 0 && extraItem) {
      await stripe.subscriptionItems.update(extraItem.id, { quantity: extra, proration_behavior: 'create_prorations' })
    } else if (extra > 0) {
      const product = await stripe.products.create({ name: extraUsersProductName(plan.name) })
      await stripe.subscriptionItems.create({
        subscription: subscription.id,
        price_data: {
          currency: subscription.currency,
          product: product.id,
          unit_amount: toStripeAmount(price.extraPerUser, currency),
          recurring: { interval: cycle === 'annual' ? 'year' : 'month' },
        },
        quantity: extra,
        proration_behavior: 'create_prorations',
      })
    } else if (extraItem) {
      await stripe.subscriptionItems.del(extraItem.id, { proration_behavior: 'create_prorations' })
    }

    await stripe.subscriptions.update(subscription.id, { metadata: { ...subscription.metadata, seats: String(seats) } })
    await admin.from('sub_accounts').update({ seats }).eq('code', account.code)
    await admin.from('subscriptions').update({ seats }).eq('sub_account', account.code)
    return json({ success: true, seats })
  } catch (err) {
    console.error('update-seats failed', err)
    return json({ error: err instanceof Error ? err.message : 'Could not update users.' }, 502)
  }
})
