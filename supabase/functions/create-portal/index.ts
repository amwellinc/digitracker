import Stripe from 'https://esm.sh/stripe@17?target=deno'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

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

  const admin = createClient(supabaseUrl, serviceKey)
  const { data: caller, error: callerError } = await admin
    .from('users')
    .select('role, sub_account, status')
    .ilike('email', authUser.email)
    .maybeSingle()
  if (callerError) return json({ error: callerError.message }, 500)
  if (!caller || caller.role !== 'Admin' || caller.status !== 'active') {
    return json({ error: 'Only an active workspace Admin can manage billing.' }, 403)
  }

  const [{ data: account, error: accountError }, { data: settings, error: settingsError }] = await Promise.all([
    admin.from('sub_accounts')
      .select('code, stripe_customer_id')
      .eq('code', caller.sub_account).maybeSingle(),
    admin.from('stripe_settings')
      .select('stripe_secret_key, success_url')
      .limit(1).maybeSingle(),
  ])
  const queryError = accountError ?? settingsError
  if (queryError) return json({ error: queryError.message }, 500)
  if (!account) return json({ error: 'Workspace not found.' }, 404)
  if (!account.stripe_customer_id) return json({ error: 'No Stripe customer is linked to this workspace yet.' }, 409)
  if (!settings?.stripe_secret_key) return json({ error: 'Online payment is not configured.' }, 503)

  try {
    const stripe = new Stripe(settings.stripe_secret_key, { apiVersion: '2024-06-20' })
    const configuredOrigin = settings.success_url ? new URL(settings.success_url).origin : null
    const appUrl = Deno.env.get('APP_URL') || configuredOrigin || 'https://digitracker-app.digi5y.co'
    const session = await stripe.billingPortal.sessions.create({
      customer: account.stripe_customer_id,
      return_url: `${new URL(appUrl).origin}/#/settings?tab=subscription`,
    })
    return json({ url: session.url })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Failed to open Stripe billing portal.' }, 502)
  }
})
