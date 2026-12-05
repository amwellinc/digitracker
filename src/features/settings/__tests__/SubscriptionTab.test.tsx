import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SubscriptionTab } from '../SubscriptionTab'

const mocked = vi.hoisted(() => ({
  user: { id: 'u1', email: 'admin@example.com', role: 'Admin', sub_account: 'AM333' },
  subscription: {
    plan: 'business',
    seats: 100,
    status: 'active',
    billing_cycle: 'monthly',
    billing_date: null,
    created_at: '2026-01-01T00:00:00Z',
  },
  plans: [
    { id: 'free', name: 'Free', price_monthly: 0, price_annual: 0, max_seats: 5, features: [], is_active: true, sort_order: 0 },
    { id: 'business', name: 'Business', price_monthly: 39.9, price_annual: 399, max_seats: 100, features: [], is_active: true, sort_order: 1 },
  ],
  prices: [{ plan_id: 'business', price_monthly: 39.9, price_annual: 382.8 }],
  invoke: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mocked.user }),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      const result = () => ({
        data: table === 'subscriptions'
          ? mocked.subscription
          : table === 'plan_configs'
          ? mocked.plans
          : table === 'sub_accounts'
          ? { trial_starts_at: null, trial_ends_at: null, stripe_customer_id: 'cus_1' }
          : mocked.prices,
        error: null,
      })
      const query: Record<string, any> = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        order: vi.fn(() => query),
        maybeSingle: vi.fn(() => Promise.resolve(result())),
        update: mocked.update,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(result()).then(resolve, reject),
      }
      return query
    }),
    functions: { invoke: mocked.invoke },
  },
}))

describe('SubscriptionTab billing actions', () => {
  beforeEach(() => {
    mocked.subscription = {
      plan: 'business',
      seats: 100,
      status: 'active',
      billing_cycle: 'monthly',
      billing_date: null,
      created_at: '2026-01-01T00:00:00Z',
    }
    mocked.invoke.mockReset().mockResolvedValue({ data: null, error: { message: 'Billing service unavailable' } })
    mocked.update.mockReset()
  })

  it('uses the Stripe portal for an existing paid subscription instead of changing local status', async () => {
    render(<SubscriptionTab />)

    fireEvent.click(await screen.findByRole('button', { name: 'Manage Billing →' }))

    await waitFor(() => {
      expect(mocked.invoke).toHaveBeenCalledWith('create-portal', {
        body: { sub_account: 'AM333' },
      })
    })
    expect(mocked.update).not.toHaveBeenCalled()
    expect(await screen.findByText('Billing service unavailable')).toBeInTheDocument()
  })

  it('sends the selected billing cycle to checkout for a free-plan upgrade', async () => {
    mocked.subscription = {
      plan: 'free',
      seats: 5,
      status: 'active',
      billing_cycle: 'monthly',
      billing_date: null,
      created_at: '2026-01-01T00:00:00Z',
    }
    render(<SubscriptionTab />)

    fireEvent.click(await screen.findByRole('button', { name: 'Annual' }))
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade →' }))

    await waitFor(() => {
      expect(mocked.invoke).toHaveBeenCalledWith('create-checkout', {
        body: { plan: 'business', billingCycle: 'annual', users: 5 },
      })
    })
  })

  it('shows the real reason when a free-plan upgrade cannot start checkout', async () => {
    mocked.subscription = { ...mocked.subscription, plan: 'free', seats: 5 }
    mocked.invoke.mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ error: 'Online payment is not configured.' }), { status: 503 }),
      },
    })
    render(<SubscriptionTab />)

    fireEvent.click(await screen.findByRole('button', { name: 'Upgrade →' }))

    expect(await screen.findByText('Online payment is not configured.')).toBeInTheDocument()
    expect(screen.queryByText(/non-2xx/i)).not.toBeInTheDocument()
  })

  it('confirms the payment when Stripe returns to the Subscription tab', async () => {
    window.location.hash = '#/settings?tab=subscription&checkout=success'
    render(<SubscriptionTab />)

    expect(await screen.findByText('Payment received — thank you!')).toBeInTheDocument()
    window.location.hash = ''
  })
})
