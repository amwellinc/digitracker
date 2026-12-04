import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GeneratePayrollPanel } from '../GeneratePayrollPanel'

const mocked = vi.hoisted(() => {
  const run = {
    id: 'run-1',
    user_id: 'staff-1',
    payment_date: '2026-11-30',
    currency: 'SGD',
    gross_salary: 3000,
    gross_salary_desc: 'Monthly salary',
    overtime_amount: 0,
    overtime_desc: '',
    incentive_amount: 0,
    incentive_desc: '',
    commission_amount: 0,
    commission_desc: '',
    cpf_amount: 200,
    cpf_desc: 'Employee contribution',
    insurance_amount: 0,
    insurance_desc: '',
    other_deduction_amount: 0,
    other_deduction_desc: '',
    net_pay: 2800,
    payment_status: 'unpaid',
    paid_at: null,
    paid_by: null,
    payment_mode: null,
    payment_reference: null,
    payslip_sent_at: null,
    created_by: 'admin-1',
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    user: { name: 'Sam Staff', email: 'sam@example.com' },
  }
  const query = {
    select: vi.fn(),
    order: vi.fn(),
    eq: vi.fn(),
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve({ data: [run], error: null }).then(resolve, reject),
  }
  query.select.mockReturnValue(query)
  query.order.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  return {
    run,
    query,
    rpc: vi.fn(),
    invoke: vi.fn(),
    user: { id: 'admin-1', role: 'Admin', sub_account: 'AM333' },
  }
})

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mocked.user }),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => mocked.query),
    rpc: mocked.rpc,
    functions: { invoke: mocked.invoke },
  },
}))

vi.mock('../PayrollRunForm', () => ({ PayrollRunForm: () => null }))
vi.mock('../PayslipView', () => ({ PayslipView: () => null }))

const staff = { id: 'staff-1', name: 'Sam Staff', email: 'sam@example.com' } as never

describe('GeneratePayrollPanel payment confirmation', () => {
  beforeEach(() => {
    mocked.rpc.mockReset().mockResolvedValue({ data: {}, error: null })
    mocked.invoke.mockReset().mockResolvedValue({
      data: { sent: true, sent_at: '2026-11-30T12:00:00Z' },
      error: null,
    })
  })

  it('records payment before emailing the employee payslip', async () => {
    render(<GeneratePayrollPanel isManager users={[staff]} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Mark Paid' }))
    fireEvent.change(screen.getByLabelText('Payment method'), { target: { value: 'Cash' } })
    fireEvent.change(screen.getByLabelText('Payment reference (optional)'), { target: { value: 'TX-123' } })
    expect(mocked.invoke).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Paid & Email Payslip' }))

    await waitFor(() => {
      expect(mocked.rpc).toHaveBeenCalledWith('mark_payroll_run_paid', {
        p_run_id: 'run-1',
        p_payment_mode: 'Cash',
        p_payment_reference: 'TX-123',
      })
      expect(mocked.invoke).toHaveBeenCalledWith('send-payslip-email', {
        body: { run_id: 'run-1', resend: false },
      })
    })
    expect(await screen.findByText('Payslip emailed to sam@example.com.')).toBeInTheDocument()
    expect(screen.getByText('Paid')).toBeInTheDocument()
  })

  it('does not send a payslip when recording payment fails', async () => {
    mocked.rpc.mockResolvedValue({ data: null, error: { message: 'Payment update failed' } })
    render(<GeneratePayrollPanel isManager users={[staff]} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Mark Paid' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Paid & Email Payslip' }))

    expect(await screen.findByText('Could not record payment: Payment update failed')).toBeInTheDocument()
    expect(mocked.invoke).not.toHaveBeenCalled()
  })
})
