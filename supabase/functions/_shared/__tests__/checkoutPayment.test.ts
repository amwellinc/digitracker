import { describe, expect, it } from 'vitest'
import { PENDING_PAYMENT, isCheckoutPaid } from '../checkoutPayment'

describe('isCheckoutPaid', () => {
  it('accepts a completed, paid checkout', () => {
    expect(isCheckoutPaid({ status: 'complete', payment_status: 'paid' })).toBe(true)
  })

  it('accepts a completed trial checkout (card collected, nothing charged yet)', () => {
    expect(isCheckoutPaid({ status: 'complete', payment_status: 'no_payment_required' })).toBe(true)
  })

  it('rejects a completed checkout whose payment is still pending', () => {
    expect(isCheckoutPaid({ status: 'complete', payment_status: 'unpaid' })).toBe(false)
  })

  it('rejects open or expired sessions', () => {
    expect(isCheckoutPaid({ status: 'open', payment_status: 'unpaid' })).toBe(false)
    expect(isCheckoutPaid({ status: 'expired', payment_status: 'unpaid' })).toBe(false)
    expect(isCheckoutPaid({})).toBe(false)
  })

  it('uses the same pending status as the database constraint', () => {
    expect(PENDING_PAYMENT).toBe('pending_payment')
  })
})
