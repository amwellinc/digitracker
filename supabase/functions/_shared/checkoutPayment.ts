// Pure helpers for paid sign-ups, kept free of Deno imports so they can be
// unit-tested with vitest.
export const PENDING_PAYMENT = 'pending_payment'

export interface CheckoutSessionLike {
  status?: string | null
  payment_status?: string | null
}

// 'paid' = charged now. 'no_payment_required' = free trial, but Checkout is
// created with payment_method_collection 'always', so a card is on file.
export function isCheckoutPaid(session: CheckoutSessionLike): boolean {
  return session.status === 'complete'
    && (session.payment_status === 'paid' || session.payment_status === 'no_payment_required')
}
