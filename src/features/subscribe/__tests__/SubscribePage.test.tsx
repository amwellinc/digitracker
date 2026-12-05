import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const invokeMock = vi.fn()
const rpcMock = vi.fn()

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => {
      const qb = {
        select: () => qb,
        eq: () => qb,
        order: () => Promise.resolve({ data: [] }),
      }
      return qb
    }),
    rpc: (...args: unknown[]) => rpcMock(...args),
    functions: { invoke: (...args: unknown[]) => invokeMock(...args) },
  },
}))

import { SubscribePage } from '../SubscribePage'

const freePlan = {
  id: 'free', name: 'Free', price_monthly: 0, price_annual: 0, max_seats: 5,
  features: [], is_active: true, sort_order: 1,
}
const usd = { code: 'USD', symbol: '$', flag: '🇺🇸', is_active: true, sort_order: 1 }

describe('SubscribePage — country and timezone at signup', () => {
  beforeEach(async () => {
    invokeMock.mockReset().mockResolvedValue({
      data: { success: true, code: 'DERM123', planName: 'Free' }, error: null,
    })
    rpcMock.mockReset().mockResolvedValue({ data: 0 })

    const { supabase } = await import('@/lib/supabase')
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      const data = table === 'plan_configs' ? [freePlan] : table === 'currencies' ? [usd] : []
      const qb = { select: () => qb, eq: () => qb, order: () => Promise.resolve({ data }) }
      return qb as unknown as ReturnType<typeof supabase.from>
    })
  })

  it('lets a new sub-account pick any country and timezone and sends both to provision-subscription', async () => {
    render(<MemoryRouter><SubscribePage /></MemoryRouter>)

    await screen.findByText('Up to 5 users')
    await userEvent.click(screen.getByRole('button', { name: /Free/ }))
    fireEvent.change(screen.getByLabelText('Number of users'), { target: { value: '3' } })

    await userEvent.type(screen.getByPlaceholderText('Acme Corp'), 'DERMITAGE')
    await userEvent.type(screen.getByPlaceholderText('you@company.com'), 'admin@dermitage.cz')
    await userEvent.selectOptions(screen.getByLabelText('Country'), 'CZ')
    await userEvent.selectOptions(screen.getByLabelText('Work Calendar Timezone'), 'Europe/Prague')
    await userEvent.click(screen.getByRole('button', { name: /continue to review/i }))

    await userEvent.click(screen.getByRole('button', { name: /start free plan/i }))

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('provision-subscription', {
      body: expect.objectContaining({
        companyName: 'DERMITAGE',
        country: 'CZ',
        timezone: 'Europe/Prague',
      }),
    }))
  })

  it('defaults the timezone and leaves country unset when the admin picks neither', async () => {
    render(<MemoryRouter><SubscribePage /></MemoryRouter>)

    await screen.findByText('Up to 5 users')
    await userEvent.click(screen.getByRole('button', { name: /Free/ }))
    fireEvent.change(screen.getByLabelText('Number of users'), { target: { value: '3' } })

    await userEvent.type(screen.getByPlaceholderText('Acme Corp'), 'Acme')
    await userEvent.type(screen.getByPlaceholderText('you@company.com'), 'a@acme.com')
    await userEvent.click(screen.getByRole('button', { name: /continue to review/i }))
    await userEvent.click(screen.getByRole('button', { name: /start free plan/i }))

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('provision-subscription', {
      body: expect.objectContaining({ country: null, timezone: 'Asia/Singapore' }),
    }))
  })
})

describe('SubscribePage — sign-up errors', () => {
  beforeEach(async () => {
    const { supabase } = await import('@/lib/supabase')
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      const data = table === 'plan_configs' ? [freePlan] : table === 'currencies' ? [usd] : []
      const qb = { select: () => qb, eq: () => qb, order: () => Promise.resolve({ data }) }
      return qb as unknown as ReturnType<typeof supabase.from>
    })
  })

  it("shows the function's own error message instead of the generic non-2xx text", async () => {
    invokeMock.mockReset().mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(
          JSON.stringify({ error: 'An account with this email already exists. Try signing in instead.' }),
          { status: 409 },
        ),
      },
    })
    render(<MemoryRouter><SubscribePage /></MemoryRouter>)

    await screen.findByText('Up to 5 users')
    await userEvent.click(screen.getByRole('button', { name: /Free/ }))
    fireEvent.change(screen.getByLabelText('Number of users'), { target: { value: '3' } })
    await userEvent.type(screen.getByPlaceholderText('Acme Corp'), 'Acme')
    await userEvent.type(screen.getByPlaceholderText('you@company.com'), 'taken@acme.com')
    await userEvent.click(screen.getByRole('button', { name: /continue to review/i }))
    await userEvent.click(screen.getByRole('button', { name: /start free plan/i }))

    expect(await screen.findByText(/already exists/i)).toBeInTheDocument()
    expect(screen.queryByText(/non-2xx/i)).not.toBeInTheDocument()
  })
})

describe('SubscribePage — team size pricing', () => {
  const business = {
    id: 'business', name: 'Business', price_monthly: 49, price_annual: 470.4, max_seats: 200,
    included_users: 10, extra_user_monthly: 5, extra_user_annual: 48,
    features: ['Payroll & emailed payslips', '-Not on Free'], is_active: true, sort_order: 2,
  }
  beforeEach(async () => {
    invokeMock.mockReset().mockResolvedValue({ data: { success: true, code: 'X', checkoutUrl: null, planName: 'Business' }, error: null })
    const { supabase } = await import('@/lib/supabase')
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      const data = table === 'plan_configs' ? [freePlan, business] : table === 'currencies' ? [usd] : []
      const qb = { select: () => qb, eq: () => qb, order: () => Promise.resolve({ data }) }
      return qb as unknown as ReturnType<typeof supabase.from>
    })
  })

  it('shows base + per-user pricing and the total for the chosen team size', async () => {
    render(<MemoryRouter initialEntries={['/subscribe?plan=business&users=25']}><SubscribePage /></MemoryRouter>)
    expect(await screen.findByText('10 users included · +$5 per extra user')).toBeInTheDocument()
    expect(screen.getByText('25 users: $124/mo')).toBeInTheDocument()
  })

  it('sends the team size to checkout', async () => {
    render(<MemoryRouter initialEntries={['/subscribe?plan=business&users=25']}><SubscribePage /></MemoryRouter>)
    await screen.findByText('25 users: $124/mo')
    await userEvent.type(screen.getByPlaceholderText('Acme Corp'), 'Acme')
    await userEvent.type(screen.getByPlaceholderText('you@company.com'), 'a@acme.com')
    await userEvent.click(screen.getByRole('button', { name: /continue to review/i }))
    expect(screen.getByText('$124 / month')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /start|subscribe|continue to payment|checkout/i }))
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('provision-subscription', {
      body: expect.objectContaining({ plan: 'business', users: 25 }),
    }))
  })

  it('blocks the Free plan for teams over the Free limit', async () => {
    render(<MemoryRouter initialEntries={['/subscribe?plan=free&users=8']}><SubscribePage /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('The Free plan is for up to 5 users')
    expect(screen.getByRole('button', { name: /continue to review/i })).toBeDisabled()
  })
})

describe('SubscribePage — prefill from the marketing-site CTA', () => {
  beforeEach(async () => {
    const { supabase } = await import('@/lib/supabase')
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      const data = table === 'plan_configs' ? [freePlan] : table === 'currencies' ? [usd] : []
      const qb = { select: () => qb, eq: () => qb, order: () => Promise.resolve({ data }) }
      return qb as unknown as ReturnType<typeof supabase.from>
    })
  })

  it('prefills the work email passed as ?email= from the marketing site', async () => {
    render(<MemoryRouter initialEntries={['/subscribe?email=owner%40acme.com']}><SubscribePage /></MemoryRouter>)

    await screen.findByText('Up to 5 users')
    expect(screen.getByPlaceholderText('you@company.com')).toHaveValue('owner@acme.com')
  })

  it('ignores an ?email= value that is not a valid email address', async () => {
    render(<MemoryRouter initialEntries={['/subscribe?email=not-an-email']}><SubscribePage /></MemoryRouter>)

    await screen.findByText('Up to 5 users')
    expect(screen.getByPlaceholderText('you@company.com')).toHaveValue('')
  })

  it('defaults to monthly billing and only switches to annual on ?cycle=annual', async () => {
    const { unmount } = render(<MemoryRouter initialEntries={['/subscribe?cycle=bogus']}><SubscribePage /></MemoryRouter>)
    await screen.findByText('Up to 5 users')
    expect(screen.getByRole('button', { name: 'Monthly' })).toHaveAttribute('aria-pressed', 'true')
    unmount()

    render(<MemoryRouter initialEntries={['/subscribe?cycle=annual']}><SubscribePage /></MemoryRouter>)
    await screen.findByText('Up to 5 users')
    expect(screen.getByRole('button', { name: /Annual/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('preselects the plan passed as ?plan=', async () => {
    render(<MemoryRouter initialEntries={['/subscribe?plan=free']}><SubscribePage /></MemoryRouter>)

    await screen.findByText('Up to 5 users')
    expect(screen.getByRole('button', { name: /Free/ })).toHaveTextContent('✓ Selected')
  })
})

describe('SubscribePage — footer link', () => {
  it('sends "Know more" visitors to the marketing site, not the app root', async () => {
    render(<MemoryRouter><SubscribePage /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: /know more about digitracker/i }))
      .toHaveAttribute('href', 'https://digitracker.digi5y.co')
  })
})
