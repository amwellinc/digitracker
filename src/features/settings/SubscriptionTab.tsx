import { useState, useEffect } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import type { Subscription } from '@/types'
import { PLAN_LABELS } from '@/lib/constants'
import { readFunctionError } from '@/lib/functionError'
import { MAX_SELF_SERVE_USERS, clampUsers, resolvePlanPrice, totalPrice } from '@/lib/seatPricing'
import { ChangeUsersPanel } from './ChangeUsersPanel'

interface PlanConfig {
  id: string
  name: string
  price_monthly: number
  price_annual: number
  max_seats: number
  included_users: number
  extra_user_monthly: number
  extra_user_annual: number
  features: string[]
  is_active: boolean
  sort_order: number
}

interface PlanPrice {
  plan_id: string
  price_monthly: number
  price_annual: number
  extra_user_monthly: number
  extra_user_annual: number
}

type BillingCycle = 'monthly' | 'annual'

const PLAN_ORDER: Record<string, number> = { free: 0, basic: 1, business: 2, professional: 3 }

type CheckoutOutcome = 'success' | 'cancelled' | null

// Stripe returns here with ?checkout=success|cancelled in the hash route.
function readCheckoutOutcome(): CheckoutOutcome {
  const query = window.location.hash.split('?')[1] ?? ''
  const value = new URLSearchParams(query).get('checkout')
  return value === 'success' || value === 'cancelled' ? value : null
}

export function SubscriptionTab() {
  const { user } = useAuth()
  const [sub, setSub] = useState<Subscription | null>(null)
  const [plans, setPlans] = useState<PlanConfig[]>([])
  const [usdPrices, setUsdPrices] = useState<PlanPrice[]>([])
  const [trial, setTrial] = useState<{
    trial_starts_at: string | null
    trial_ends_at: string | null
    stripe_customer_id: string | null
  } | null>(null)
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly')
  const [loading, setLoading] = useState(true)
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null)
  const [portalLoading, setPortalLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checkoutOutcome] = useState<CheckoutOutcome>(readCheckoutOutcome)
  const [teamSize, setTeamSize] = useState(10)

  useEffect(() => {
    if (!user) return
    void (async () => {
      try {
        const [subscription, planResult, trialResult, priceResult] = await Promise.all([
          supabase.from('subscriptions').select('*').eq('sub_account', user.sub_account).maybeSingle(),
          supabase.from('plan_configs').select('*').eq('is_active', true).order('sort_order'),
          supabase.from('sub_accounts').select('trial_starts_at, trial_ends_at, stripe_customer_id').eq('code', user.sub_account).maybeSingle(),
          supabase.from('plan_currency_pricing').select('plan_id, price_monthly, price_annual, extra_user_monthly, extra_user_annual').eq('currency_code', 'USD'),
        ])
        const loadError = subscription.error ?? planResult.error ?? trialResult.error ?? priceResult.error
        if (loadError) setError(`Unable to load subscription details: ${loadError.message}`)
        setSub(subscription.data as Subscription | null)
        if (subscription.data?.billing_cycle === 'annual') setBillingCycle('annual')
        if (subscription.data?.seats) setTeamSize(clampUsers(Number(subscription.data.seats)))
        setPlans((planResult.data ?? []) as PlanConfig[])
        setTrial(trialResult.data as {
          trial_starts_at: string | null
          trial_ends_at: string | null
          stripe_customer_id: string | null
        } | null)
        setUsdPrices((priceResult.data ?? []) as PlanPrice[])
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load subscription details.')
      } finally {
        setLoading(false)
      }
    })()
  }, [user])

  const currentPlan = sub?.plan ?? 'free'
  const currentConfig = plans.find(p => p.id === currentPlan)
  const currentCyclePrice = currentConfig
    ? resolvePlanPrice(currentConfig, usdPrices.find(p => p.plan_id === currentPlan), billingCycle)
    : null
  const extraLabel = `$${currentCyclePrice?.extraPerUser ?? 0}/${billingCycle === 'annual' ? 'year' : 'month'}`
  const currentIdx = PLAN_ORDER[currentPlan] ?? 0

  async function handleUpgrade(plan: PlanConfig) {
    if (!user) return
    if (currentPlan !== 'free' && trial?.stripe_customer_id) {
      await handlePortal()
      return
    }
    setCheckoutLoading(plan.id)
    setError(null)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('create-checkout', {
        body: { plan: plan.id, billingCycle, users: teamSize },
      })
      if (fnErr) throw new Error(await readFunctionError(fnErr))
      if (!data?.url) throw new Error(data?.error ?? 'Checkout could not be started.')
      window.location.href = data.url as string
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : 'Checkout could not be started.')
    } finally {
      setCheckoutLoading(null)
    }
  }

  async function handlePortal() {
    if (!user) return
    setPortalLoading(true)
    setError(null)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('create-portal', {
        body: { sub_account: user.sub_account },
      })
      if (fnErr) throw new Error(await readFunctionError(fnErr))
      if (!data?.url) throw new Error(data?.error ?? 'Billing portal could not be opened.')
      window.location.href = data.url as string
    } catch (portalError) {
      setError(portalError instanceof Error ? portalError.message : 'Billing portal could not be opened.')
    } finally {
      setPortalLoading(false)
    }
  }

  async function handleManageBilling() {
    if (trial?.stripe_customer_id) {
      await handlePortal()
      return
    }
    const currentPlanConfig = plans.find(plan => plan.id === currentPlan)
    if (currentPlanConfig && currentPlan !== 'free') await handleUpgrade(currentPlanConfig)
  }

  if (loading) {
    return <div className="flex items-center justify-center h-40 text-sm text-gray-400">Loading subscription…</div>
  }

  return (
    <div>
      {/* Current Plan Banner */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-1">Current Plan</h2>
            <div className="flex items-center gap-3 flex-wrap">
              <span className="inline-block bg-violet-100 text-violet-700 text-sm font-semibold px-3 py-1 rounded-full">
                {PLAN_LABELS[currentPlan] ?? currentPlan}
              </span>
              {sub?.status && (
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                  sub.status === 'active'    ? 'bg-green-100 text-green-700' :
                  sub.status === 'trialing'  ? 'bg-amber-100 text-amber-700' :
                  sub.status === 'cancelled' ? 'bg-red-100 text-red-600' :
                  'bg-gray-100 text-gray-600'
                }`}>
                  {sub.status}
                </span>
              )}
            </div>
            {sub && (
              <div className="mt-3 text-sm text-gray-500 space-y-1">
                {sub.seats > 0 && (
                  <p>Seats: <strong className="text-gray-700">{sub.seats}</strong></p>
                )}
                {sub.billing_cycle && (
                  <p>Billing: <strong className="text-gray-700 capitalize">{sub.billing_cycle}</strong></p>
                )}
                {sub.billing_date && (
                  <p>
                    {sub.status === 'cancelled' ? 'Access until' : 'Next billing'}:{' '}
                    <strong className="text-gray-700">
                      {new Date(sub.billing_date).toLocaleDateString('en-SG', { year: 'numeric', month: 'long', day: 'numeric' })}
                    </strong>
                  </p>
                )}
                {trial?.trial_starts_at && trial?.trial_ends_at && (
                  <p>
                    Trial period:{' '}
                    <strong className="text-gray-700">
                      {new Date(trial.trial_starts_at).toLocaleDateString('en-SG', { year: 'numeric', month: 'long', day: 'numeric' })}
                      {' – '}
                      {new Date(trial.trial_ends_at).toLocaleDateString('en-SG', { year: 'numeric', month: 'long', day: 'numeric' })}
                    </strong>
                  </p>
                )}
                <p>Account since: <strong className="text-gray-700">
                  {new Date(sub.created_at).toLocaleDateString('en-SG', { year: 'numeric', month: 'long', day: 'numeric' })}
                </strong></p>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            {currentPlan !== 'free' && (
              <button onClick={() => void handleManageBilling()} disabled={portalLoading} className="btn-ghost text-sm">
                {portalLoading ? 'Loading…' : trial?.stripe_customer_id ? 'Manage Billing →' : 'Set up Billing →'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Billing History */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 mb-6">
        <h3 className="text-sm font-semibold text-gray-800 mb-3">Billing History</h3>
        {sub ? (
          <div className="divide-y divide-gray-50">
            <div className="flex justify-between py-2.5 text-sm">
              <span className="text-gray-600">Account created</span>
              <span className="font-medium text-gray-800">
                {new Date(sub.created_at).toLocaleDateString('en-SG', { year: 'numeric', month: 'long', day: 'numeric' })}
              </span>
            </div>
            {sub.status === 'cancelled' && (
              <div className="flex justify-between py-2.5 text-sm">
                <span className="text-red-500">Subscription cancelled</span>
                <span className="font-medium text-red-600">Account marked cancelled</span>
              </div>
            )}
            <p className="text-xs text-gray-400 pt-3">Invoices and receipts are available from Manage Billing.</p>
          </div>
        ) : (
          <p className="text-sm text-gray-400">No billing records yet.</p>
        )}
      </div>

      {checkoutOutcome === 'success' && (
        <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 mb-6 text-sm text-emerald-800">
          <p className="font-semibold">Payment received — thank you!</p>
          <p className="mt-1">Your new plan is being activated and a payment receipt has been emailed to the workspace Admin. If the plan below hasn't changed yet, refresh this page in a minute.</p>
        </div>
      )}
      {checkoutOutcome === 'cancelled' && (
        <div role="status" className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-sm text-amber-800">
          Checkout was cancelled — you have not been charged and your plan has not changed.
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 text-sm text-red-700">{error}</div>
      )}
      {/* Pricing Cards */}
      <h3 className="text-base font-semibold text-gray-800 mb-4">Plans & Pricing</h3>
      <div className="flex justify-end mb-4">
        <div className="inline-flex rounded-lg border border-gray-200 bg-white p-1 text-sm">
          {(['monthly', 'annual'] as BillingCycle[]).map(cycle => (
            <button
              key={cycle}
              type="button"
              onClick={() => setBillingCycle(cycle)}
              className={`px-3 py-2 rounded-md font-medium ${
                billingCycle === cycle ? 'bg-violet-600 text-white' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              {cycle === 'monthly' ? 'Monthly' : 'Annual'}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          Team size
          <input type="number" min={1} max={MAX_SELF_SERVE_USERS} value={teamSize} aria-label="Team size"
            onChange={e => setTeamSize(clampUsers(Number(e.target.value)))}
            className="w-20 rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
          users
        </label>
      </div>
      {currentPlan !== 'free' && trial?.stripe_customer_id && currentConfig && (
        <ChangeUsersPanel
          currentSeats={sub?.seats ?? currentConfig.included_users}
          includedUsers={currentConfig.included_users}
          extraPerUserLabel={extraLabel}
          onChanged={seats => setSub(prev => (prev ? { ...prev, seats } : prev))}
        />
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {plans.map(plan => {
          const isCurrent = plan.id === currentPlan
          const planIdx = PLAN_ORDER[plan.id] ?? 0
          const isDowngrade = planIdx < currentIdx
          const isUpgrade = planIdx > currentIdx
          const price = usdPrices.find(item => item.plan_id === plan.id)
          const monthlyPrice = price?.price_monthly ?? plan.price_monthly
          const annualPrice = price?.price_annual ?? plan.price_annual
          const cyclePrice = resolvePlanPrice(plan, price, billingCycle)
          const teamTotal = totalPrice(cyclePrice, teamSize)

          return (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-2xl border-2 p-5 transition-shadow ${
                plan.id === 'business'
                  ? 'border-violet-500 shadow-lg shadow-violet-100'
                  : isCurrent
                  ? 'border-green-400'
                  : 'border-gray-200'
              }`}
            >
              {plan.id === 'business' && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="bg-violet-600 text-white text-xs font-semibold px-3 py-1 rounded-full whitespace-nowrap">
                    Most Popular
                  </span>
                </div>
              )}
              {isCurrent && (
                <div className="absolute -top-3 right-4">
                  <span className="bg-green-600 text-white text-xs font-semibold px-3 py-1 rounded-full">
                    Current
                  </span>
                </div>
              )}

              <div className="mb-4">
                <h4 className="text-base font-bold text-gray-900">{PLAN_LABELS[plan.id] ?? plan.name}</h4>
                <div className="flex items-end gap-1 mt-1">
                  <span className="text-2xl font-extrabold text-gray-900">
                    {monthlyPrice === 0
                      ? 'Free'
                      : `$${(billingCycle === 'annual' ? annualPrice : monthlyPrice).toFixed(2)}`}
                  </span>
                  {monthlyPrice > 0 && <span className="text-gray-500 text-sm mb-0.5">/{billingCycle === 'annual' ? 'yr' : 'mo'}</span>}
                </div>
                {annualPrice > 0 && (
                  <p className="text-xs text-gray-500 mt-0.5">
                    {billingCycle === 'annual'
                      ? `$${(annualPrice / 12).toFixed(2)}/mo effective · `
                      : `Annual $${annualPrice.toFixed(2)} · `}
                    save {Math.round((1 - annualPrice / (monthlyPrice * 12)) * 100)}%
                  </p>
                )}
                <p className="text-xs text-gray-500 mt-1">
                  {plan.id === 'free'
                    ? `Up to ${plan.max_seats.toLocaleString()} users`
                    : `${plan.included_users} users included · +$${cyclePrice.extraPerUser} per extra user`}
                </p>
                {plan.id !== 'free' && (
                  <p className="mt-2 rounded-md bg-violet-50 px-2 py-1 text-xs font-semibold text-violet-800">
                    {teamSize} users: ${teamTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })}/{billingCycle === 'annual' ? 'yr' : 'mo'}
                  </p>
                )}
              </div>

              <ul className="space-y-1.5 flex-1 mb-5">
                {plan.features.map(f => f.startsWith('-') ? (
                  <li key={f} className="flex items-start gap-2 text-xs text-gray-400">
                    <span className="mt-0.5 flex-shrink-0">·</span>
                    {f.slice(1)}
                  </li>
                ) : (
                  <li key={f} className="flex items-start gap-2 text-xs text-gray-600">
                    <span className="text-green-500 mt-0.5 flex-shrink-0">✓</span>
                    {f}
                  </li>
                ))}
              </ul>

              {isCurrent ? (
                <div className="border border-green-400 rounded-lg py-2 text-center text-sm font-medium text-green-600">
                  Current Plan
                </div>
              ) : plan.id === 'free' ? (
                isDowngrade ? (
                  <button
                    onClick={() => void handleManageBilling()}
                    disabled={portalLoading}
                    className="w-full border border-gray-300 text-gray-600 hover:bg-gray-50 rounded-lg py-2 text-sm font-semibold disabled:opacity-50"
                  >
                    {portalLoading ? 'Opening billing…' : trial?.stripe_customer_id ? 'Change in billing portal →' : 'Set up billing →'}
                  </button>
                ) : null
              ) : (
                <button
                  onClick={() => void handleUpgrade(plan)}
                  disabled={checkoutLoading === plan.id || (currentPlan !== 'free' && trial?.stripe_customer_id && portalLoading) || isCurrent}
                  className={`w-full rounded-lg py-2 text-sm font-semibold transition-colors ${
                    plan.id === 'business'
                      ? 'bg-violet-600 text-white hover:bg-violet-700'
                      : isUpgrade
                      ? 'bg-gray-900 text-white hover:bg-gray-800'
                      : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
                  } disabled:opacity-50`}
                >
                  {checkoutLoading === plan.id || (currentPlan !== 'free' && trial?.stripe_customer_id && portalLoading)
                    ? 'Opening billing…'
                    : currentPlan !== 'free' && trial?.stripe_customer_id
                    ? 'Change in billing portal →'
                    : isDowngrade
                    ? 'Downgrade'
                    : 'Upgrade →'}
                </button>
              )}
            </div>
          )
        })}
      </div>

      <p className="text-xs text-gray-400 mt-4">
        Payments processed securely by Stripe. Change plans, update payment details, or cancel from Manage Billing.
      </p>
    </div>
  )
}
