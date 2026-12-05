import { describe, expect, it } from 'vitest'
import { buildCheckoutItems, extraUsersProductName } from '../checkoutItems'

const price = { base: 49, extraPerUser: 5, includedUsers: 10 }

describe('buildCheckoutItems', () => {
  it('charges only the base for up to the included users', () => {
    const items = buildCheckoutItems('Business', price, 8, 'USD', 'monthly')
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      quantity: 1,
      price_data: { currency: 'usd', unit_amount: 4900, recurring: { interval: 'month' },
        product_data: { name: 'DIGITRACKER — Business (Monthly)', description: 'Includes 10 users' } },
    })
  })

  it('adds an additional-users line for users beyond the included ones', () => {
    const items = buildCheckoutItems('Business', { base: 470.4, extraPerUser: 48, includedUsers: 10 }, 25, 'USD', 'annual')
    expect(items[1]).toMatchObject({
      quantity: 15,
      price_data: { unit_amount: 4800, recurring: { interval: 'year' }, product_data: { name: extraUsersProductName('Business') } },
    })
    expect(items[0].price_data.unit_amount).toBe(47040)
  })

  it('uses zero-decimal amounts for JPY', () => {
    const items = buildCheckoutItems('Starter', { base: 2860, extraPerUser: 450, includedUsers: 10 }, 12, 'JPY', 'monthly')
    expect(items.map(i => i.price_data.unit_amount)).toEqual([2860, 450])
  })
})
