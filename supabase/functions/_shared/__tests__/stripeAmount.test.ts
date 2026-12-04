import { describe, expect, it } from 'vitest'
import { fromStripeAmount, toStripeAmount } from '../stripeAmount'

describe('toStripeAmount', () => {
  it('uses zero-decimal minor units for JPY', () => {
    expect(toStripeAmount(1200, 'JPY')).toBe(1200)
  })

  it('converts two-decimal currencies to minor units', () => {
    expect(toStripeAmount(19.9, 'USD')).toBe(1990)
  })

  it('rejects invalid prices', () => {
    expect(() => toStripeAmount(Number.POSITIVE_INFINITY, 'USD')).toThrow(RangeError)
    expect(() => toStripeAmount(19.9, 'JPY')).toThrow(RangeError)
  })
})

describe('fromStripeAmount', () => {
  it('uses the correct major unit for zero-decimal currencies', () => {
    expect(fromStripeAmount(1200, 'JPY')).toBe(1200)
  })

  it('converts two-decimal currencies and leaves missing amounts null', () => {
    expect(fromStripeAmount(1990, 'USD')).toBe(19.9)
    expect(fromStripeAmount(null, 'USD')).toBeNull()
  })
})
