// Paid self-service sign-ups stay locked ('pending_payment') until Stripe
// confirms the checkout. provision-subscription creates the pending rows;
// stripe-webhook calls activatePaidSignup once checkout.session.completed
// arrives, and deletePendingSignup when the session expires unpaid.
import type { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendInviteAndInvoiceEmail, sendPaymentReceiptEmail } from './inviteEmail.ts'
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

export interface PaymentDetails {
  amount: number | null
  currency: string | null
  billingCycle: 'monthly' | 'annual'
  nextBillingDate: string | null
  receiptUrl: string | null
  receiptNumber: string | null
}

export interface ActivationResult {
  error: string | null
  // Slow follow-up work (emails, notifications). The webhook runs it after
  // replying to Stripe, so Stripe never times out waiting on SMTP.
  followUp: (() => Promise<void>) | null
}

async function notifySuperAdmins(admin: Admin, message: string): Promise<void> {
  const { data: superAdmins } = await admin
    .from('users').select('id').eq('role', 'Super-Admin').eq('status', 'active')
  if (!superAdmins || superAdmins.length === 0) return
  const { error } = await admin.from('notifications').insert(
    superAdmins.map((s: { id: string }) => ({ user_id: s.id, type: 'new_subscription', message, read: false })),
  )
  if (error) console.error('paidSignup: notify Super-Admins failed', error)
}

async function loadAccount(admin: Admin, code: string) {
  const [{ data: account }, { data: subscription }] = await Promise.all([
    admin.from('sub_accounts')
      .select('company_name, plan, status, trial_starts_at, trial_ends_at')
      .eq('code', code).maybeSingle(),
    admin.from('subscriptions').select('status, billing_cycle').eq('sub_account', code).maybeSingle(),
  ])
  const { data: planCfg } = await admin
    .from('plan_configs').select('name').eq('id', account?.plan ?? '').maybeSingle()
  return {
    account,
    subscription,
    planName: (planCfg?.name ?? account?.plan ?? 'Paid') as string,
    companyName: (account?.company_name ?? code) as string,
  }
}

// Unlocks a new paid sign-up (fast, awaited) and returns the welcome/receipt
// email as follow-up work. Idempotent: the conditional update only matches
// while the admin user is still pending, so a Stripe redelivery never sends
// a second invite.
export async function activatePaidSignup(
  admin: Admin,
  code: string,
  payment: PaymentDetails,
): Promise<ActivationResult> {
  const { data: activated, error: activateErr } = await admin
    .from('users')
    .update({ status: 'active' })
    .eq('sub_account', code)
    .eq('status', PENDING_PAYMENT)
    .select('id, name, email')
  if (activateErr) return { error: activateErr.message, followUp: null }
  if (!activated || activated.length === 0) return { error: null, followUp: null } // already active

  const { account, subscription, planName, companyName } = await loadAccount(admin, code)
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

  const owner = activated[0] as { id: string; name: string; email: string }
  const followUp = async () => {
    // The Auth user was created at sign-up, so 'invite' would fail here;
    // 'recovery' gives a fresh link to the same set-password page.
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'recovery', email: owner.email, options: { redirectTo: `${APP_URL}/auth/reset` },
    })
    const inviteLink = linkData?.properties?.action_link ?? null

    const sent = await sendInviteAndInvoiceEmail(admin, {
      companyName,
      adminName: owner.name || companyName,
      adminEmail: owner.email,
      planName,
      priceForEmail: formatPrice(payment.amount, payment.currency, payment.billingCycle),
      trialStartsAt: account?.trial_starts_at ?? null,
      trialEndsAt: account?.trial_ends_at ?? null,
      inviteLink,
      workspaceCode: code,
      paid: {
        amountPaid: formatAmount(payment.amount, payment.currency),
        billingCycle: payment.billingCycle,
        nextBillingDate: payment.nextBillingDate,
        receiptUrl: payment.receiptUrl,
        receiptNumber: payment.receiptNumber,
      },
    })

    const emailProblem = sent.sent ? null : (sent.error ?? linkErr?.message ?? 'unknown')
    await notifySuperAdmins(admin, emailProblem
      ? `Paid signup confirmed: ${companyName} (${owner.email}), ${planName}. ⚠️ Welcome email failed (${emailProblem}). Activation link: ${inviteLink ?? 'unavailable'}`
      : `Paid signup confirmed: ${companyName} (${owner.email}), ${planName}. Welcome + receipt email sent.`)
  }
  return { error: null, followUp }
}

// An existing workspace paid for a plan (e.g. Free -> Standard): email the
// workspace Admin a payment receipt and tell Super-Admins.
export async function sendUpgradeReceipt(
  admin: Admin,
  code: string,
  payment: PaymentDetails,
): Promise<void> {
  const { account, planName, companyName } = await loadAccount(admin, code)
  const { data: owner } = await admin
    .from('users').select('name, email')
    .eq('sub_account', code).eq('role', 'Admin').eq('status', 'active')
    .order('created_at', { ascending: true }).limit(1).maybeSingle()
  if (!owner?.email) return

  const sent = await sendPaymentReceiptEmail(admin, {
    toEmail: owner.email,
    adminName: owner.name || companyName,
    companyName,
    planName,
    workspaceCode: code,
    amountPaid: formatAmount(payment.amount, payment.currency),
    priceForEmail: formatPrice(payment.amount, payment.currency, payment.billingCycle),
    billingCycle: payment.billingCycle,
    nextBillingDate: payment.nextBillingDate,
    trialEndsAt: account?.trial_ends_at ?? null,
    receiptUrl: payment.receiptUrl,
    receiptNumber: payment.receiptNumber,
  })
  await notifySuperAdmins(admin, sent.sent
    ? `Plan upgrade paid: ${companyName} (${owner.email}) is now on ${planName}. Receipt emailed.`
    : `Plan upgrade paid: ${companyName} (${owner.email}) is now on ${planName}. ⚠️ Receipt email failed (${sent.error ?? 'unknown'}).`)
}

function formatAmount(amount: number | null, currency: string | null): string {
  if (amount == null || !currency) return '—'
  return `${currency.toUpperCase()} ${amount.toFixed(2)}`
}

function formatPrice(amount: number | null, currency: string | null, cycle: string): string {
  if (amount == null || !currency) return 'Paid plan'
  return `${formatAmount(amount, currency)} / ${cycle === 'annual' ? 'year' : 'month'}`
}
