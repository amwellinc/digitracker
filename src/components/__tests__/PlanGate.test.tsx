import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { PlanGate } from '../PlanGate'

const state = vi.hoisted(() => ({ role: 'Admin', features: [] as string[] }))
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { role: state.role, sub_account: 'X' } }) }))
vi.mock('@/lib/planFeatures', async (orig) => ({
  ...(await orig<typeof import('@/lib/planFeatures')>()),
  useWorkspacePlan: () => ({ plan: null, loading: false, has: (f: string) => state.features.includes(f) }),
}))

describe('PlanGate', () => {
  it('shows the feature when the plan includes it', () => {
    state.features = ['payroll']
    render(<MemoryRouter><PlanGate feature="payroll"><p>Payroll screen</p></PlanGate></MemoryRouter>)
    expect(screen.getByText('Payroll screen')).toBeInTheDocument()
  })

  it('offers Admins an upgrade link when it does not', () => {
    state.role = 'Admin'
    state.features = []
    render(<MemoryRouter><PlanGate feature="payroll"><p>Payroll screen</p></PlanGate></MemoryRouter>)
    expect(screen.queryByText('Payroll screen')).not.toBeInTheDocument()
    expect(screen.getByText('Payroll and payslips is on the Business plan')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /See plans & upgrade/ })).toHaveAttribute('href', '/settings?tab=subscription')
  })

  it('tells other roles to ask their Admin', () => {
    state.role = 'Manager'
    state.features = []
    render(<MemoryRouter><PlanGate feature="ai_insights"><p>x</p></PlanGate></MemoryRouter>)
    expect(screen.getByText('AI app & website insights is on the Professional plan')).toBeInTheDocument()
    expect(screen.getByText('Ask your Admin to upgrade to use this.')).toBeInTheDocument()
  })
})
