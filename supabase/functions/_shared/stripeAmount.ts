const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF',
  'VND', 'VUV', 'XAF', 'XOF', 'XPF',
])

export function toStripeAmount(amount: number, currency: string): number {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError('Price must be a non-negative amount within Stripe limits.')
  }
  const zeroDecimal = ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase())
  if (zeroDecimal && !Number.isInteger(amount)) {
    throw new RangeError('This currency requires a whole-number price.')
  }
  const minorUnits = zeroDecimal ? amount : amount * 100
  const rounded = Math.round(minorUnits)
  if (!Number.isSafeInteger(rounded) || rounded < 0) {
    throw new RangeError('Price must be a non-negative amount within Stripe limits.')
  }
  return rounded
}

export function fromStripeAmount(amount: number | null | undefined, currency: string | null | undefined): number | null {
  if (amount == null) return null
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError('Stripe amount must be a non-negative integer.')
  }
  if (!currency) throw new RangeError('Currency is required to convert a Stripe amount.')
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? amount : amount / 100
}
