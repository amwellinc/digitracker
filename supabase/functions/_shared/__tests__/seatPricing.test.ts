import { describe, expect, it } from 'vitest'
import { billedExtraUsers, clampUsers, resolvePlanPrice, seatsFor, totalPrice } from '../seatPricing'

const business = { price_monthly: 49, price_annual: 470.4, extra_user_monthly: 5, extra_user_annual: 48, included_users: 10 }

describe('seat pricing', () => {
  it('uses the plan defaults, or a currency row when given', () => {
    expect(resolvePlanPrice(business, null, 'monthly')).toEqual({ base: 49, extraPerUser: 5, includedUsers: 10 })
    expect(resolvePlanPrice(business, null, 'annual')).toEqual({ base: 470.4, extraPerUser: 48, includedUsers: 10 })
    const sgd = { price_monthly: 66, price_annual: 633.6, extra_user_monthly: 7, extra_user_annual: 67.2 }
    expect(resolvePlanPrice(business, sgd, 'monthly')).toEqual({ base: 66, extraPerUser: 7, includedUsers: 10 })
  })

  it('charges only users beyond the included ones', () => {
    const price = resolvePlanPrice(business, null, 'monthly')
    expect(totalPrice(price, 5)).toBe(49)
    expect(totalPrice(price, 10)).toBe(49)
    expect(totalPrice(price, 25)).toBe(124)
    expect(totalPrice(price, 100)).toBe(499)
    expect(billedExtraUsers(25, 10)).toBe(15)
  })

  it('keeps annual decimals exact', () => {
    expect(totalPrice(resolvePlanPrice(business, null, 'annual'), 11)).toBe(518.4)
  })

  it('clamps user counts and gives at least the included seats', () => {
    expect(clampUsers(0)).toBe(1)
    expect(clampUsers(12.2)).toBe(13)
    expect(clampUsers(5000)).toBe(200)
    expect(clampUsers(Number.NaN)).toBe(1)
    expect(seatsFor(3, 10)).toBe(10)
    expect(seatsFor(25, 10)).toBe(25)
  })
})
