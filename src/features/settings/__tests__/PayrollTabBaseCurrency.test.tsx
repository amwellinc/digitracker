import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PayrollTab } from '../PayrollTab'

const mocked = vi.hoisted(() => {
  const entry = {
    id: 'entry-1',
    user_id: 'staff-1',
    payment_date: '2026-12-07',
    description: 'December salary',
    amount: 38000,
    currency: 'INR',
    payment_mode: 'Bank Transfer',
    payroll_run_id: null,
    created_at: '2026-12-07T00:00:00Z',
    created_by: 'admin-1',
    user: { name: 'Darshana', email: 'darshana@example.com' },
    creator: { name: 'Admin' },
  }
  const base = { entry_id: 'entry-1', base_currency: 'SGD', base_amount: 523.9 }
  const tables: string[] = []

  function query(result: unknown) {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'order', 'eq', 'in']) q[m] = vi.fn(() => q)
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject)
    return q
  }

  return {
    entry,
    tables,
    user: { id: 'admin-1', role: 'Admin', sub_account: 'AM333' } as { id: string; role: string; sub_account: string },
    from: vi.fn((table: string) => {
      tables.push(table)
      if (table === 'payroll_entries') return query({ data: [entry], error: null })
      if (table === 'payroll_entry_base_amounts') return query({ data: [base], error: null })
      if (table === 'users') return query({ data: [{ id: 'staff-1', name: 'Darshana', email: 'darshana@example.com', role: 'Staff', status: 'active' }], error: null })
      return query({ data: [], error: null })
    }),
  }
})

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocked.user }) }))
vi.mock('@/hooks/useSubAccountTimezone', () => ({ useSubAccountTimezone: () => 'Asia/Singapore' }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: mocked.from,
    rpc: vi.fn(() => Promise.resolve({ data: [{ id: 'staff-1', name: 'Darshana', role: 'Staff', status: 'active' }], error: null })),
  },
}))
vi.mock('../PayrollSettingsPanel', () => ({ PayrollSettingsPanel: () => null }))
vi.mock('../GeneratePayrollPanel', () => ({ GeneratePayrollPanel: () => null }))
vi.mock('../PayrollReportExport', () => ({ PayrollReportExport: () => null }))

describe('PayrollTab base currency', () => {
  beforeEach(() => {
    mocked.tables.length = 0
    mocked.from.mockClear()
  })

  it('shows Admins the base currency fields and the base amount in Payment History', async () => {
    mocked.user = { id: 'admin-1', role: 'Admin', sub_account: 'AM333' }
    render(<PayrollTab />)

    expect(await screen.findByLabelText('Base Amount')).toBeInTheDocument()
    expect(screen.getByLabelText('Base Currency')).toBeInTheDocument()
    expect(await screen.findByText('SGD 523.90')).toBeInTheDocument()
    expect(screen.getByText('Base Amount', { selector: 'th' })).toBeInTheDocument()
  })

  it('never shows or requests the base currency for Staff', async () => {
    mocked.user = { id: 'staff-1', role: 'Staff', sub_account: 'AM333' }
    render(<PayrollTab />)

    expect(await screen.findByText('December salary')).toBeInTheDocument()
    expect(screen.queryByText(/523\.90/)).not.toBeInTheDocument()
    expect(screen.queryByText('Base Amount')).not.toBeInTheDocument()
    expect(mocked.tables).not.toContain('payroll_entry_base_amounts')
  })

  it('never shows or requests the base currency for Managers', async () => {
    mocked.user = { id: 'mgr-1', role: 'Manager', sub_account: 'AM333' }
    render(<PayrollTab />)

    await waitFor(() => expect(mocked.tables).toContain('payroll_entries'))
    expect(screen.queryByLabelText('Base Amount')).not.toBeInTheDocument()
    expect(screen.queryByText(/523\.90/)).not.toBeInTheDocument()
    expect(mocked.tables).not.toContain('payroll_entry_base_amounts')
  })
})
