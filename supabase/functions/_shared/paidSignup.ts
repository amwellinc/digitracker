// Paid self-service sign-ups stay locked ('pending_payment') until Stripe
// confirms the checkout. provision-subscription creates the pending rows;
// stripe-webhook calls activatePaidSignup once checkout.session.completed
// arrives, and deletePendingSignup when the session expires unpaid.
import type { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendInviteAndInvoiceEmail } from './inviteEmail.ts'
import { PENDING_PAYMENT } from './checkoutPayment.ts'

export { PENDING_PAYMENT, isCheckoutPaid } from './checkoutPayment.ts'

type Admin = ReturnType<typeof createClient>

export const APP_URL = 'https://digitracker-app.digi5y.co'

// Removes an unpaid sign-up so the same email can try again. Only touches
// rows still in pending_payment — an activated account is never deleted.
export async function deletePendingSignup(admin: Admin, code: string): Promise<string | null> {
  const { data: account, error } = await admin
    .from('sub_accounts').select('code, status').eq('code', code).maybeSingle()
  if (error) return error.message
  if (!account || account.status !== PENDING_PAYMENT) return null

  const { data: users } = await admin
    .from('users').select('id').eq('sub_account', code).eq('status', PENDING_PAYMENT)

  await admin.from('subscriptions').delete().eq('sub_account', code)
  await admin.from('users').delete().eq('sub_account', code).eq('status', PENDING_PAYMENT)
  await admin.from('sub_accounts').delete().eq('code', code).eq('status', PENDING_PAYMENT)
  for (const u of users ?? []) {
    await admin.auth.admin.deleteUser((u as { id: string }).id).catch(() => {})
  }
  return null
}

function formatPrice(amountTotal: number | null, currency: string | null, cycle: string): string {
  if (amountTotal == null || !currency) return 'Paid plan'
  return `${currency.toUpperCase()} ${amountTotal.toFixed(2)} / ${cycle === 'annual' ? 'year' : 'month'}`
}

// Unlocks the account and sends the invite. Idempotent: the conditional
// update only matches while the admin user is still pending, so a Stripe
// redelivery never sends a second invite.
export async function activatePaidSignup(
  admin: Admin,
  code: string,
  payment: { amount: number | null; currency: string | null },
): Promise<string | null> {
  const { data: activated, error: activateErr } = await admin
    .from('users')
    .update({ status: 'active' })
    .eq('sub_account', code)
    .eq('status', PENDING_PAYMENT)
    .select('id, name, email')
  if (activateErr) return activateErr.message
  if (!activated || activated.length === 0) return null // already active

  const [{ data: account }, { data: subscription }] = await Promise.all([
    admin.from('sub_accounts')
      .select('company_name, plan, status, trial_starts_at, trial_ends_at')
      .eq('code', code).maybeSingle(),
    admin.from('subscriptions').select('status, billing_cycle').eq('sub_account', code).maybeSingle(),
  ])
  // syncSubscription normally sets these from Stripe; this covers the case
  // where it has not run yet so nothing is left pending after payment.
  if (account?.status === PENDING_PAYMENT) {
    await admin.from('sub_accounts').update({ status: 'active' }).eq('code', code)
  }
  if (subscription?.status === PENDING_PAYMENT) {
    await admin.from('subscriptions')
      .update({ status: account?.trial_ends_at ? 'trialing' : 'active' })
      .eq('sub_account', code)
  }

  const { data: planCfg } = await admin
    .from('plan_configs').select('name').eq('id', account?.plan ?? '').maybeSingle()
  const planName = planCfg?.name ?? account?.plan ?? 'Paid'
  const companyName = account?.company_name ?? code

  const owner = activated[0] as { id: string; name: string; email: string }
  const redirectTo = `${APP_URL}/auth/reset`
  // The Auth user was created at sign-up, so 'invite' would fail here;
  // 'recovery' gives a fresh link to the same set-password page.
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: 'recovery', email: owner.email, options: { redirectTo },
  })
  const inviteLink = linkData?.properties?.action_link ?? null

  const sent = await sendInviteAndInvoiceEmail(admin, {
    companyName,
    adminName: owner.name || companyName,
    adminEmail: owner.email,
    planName,
    priceForEmail: formatPrice(payment.amount, payment.currency, subscription?.billing_cycle ?? 'monthly'),
    trialStartsAt: account?.trial_starts_at ?? null,
    trialEndsAt: account?.trial_ends_at ?? null,
    inviteLink,
  })

  const emailProblem = sent.sent ? null : (sent.error ?? linkErr?.message ?? 'unknown')
  const message = emailProblem
    ? `Paid signup confirmed: ${companyName} (${owner.email}), ${planName}. ⚠️ Invite email failed (${emailProblem}). Invite link: ${inviteLink ?? 'unavailable'}`
    : `Paid signup confirmed: ${companyName} (${owner.email}), ${planName}.`

  const { data: superAdmins } = await admin
    .from('users').select('id').eq('role', 'Super-Admin').eq('status', 'active')
  if (superAdmins && superAdmins.length > 0) {
    const { error } = await admin.from('notifications').insert(
      superAdmins.map((s: { id: string }) => ({ user_id: s.id, type: 'new_subscription', message, read: false })),
    )
    if (error) console.error('activatePaidSignup: notify Super-Admins failed', error)
  }
  return null
}
