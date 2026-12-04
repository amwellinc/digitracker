// Customer-facing account emails for self-service sign-up and billing.
//
// sendInviteAndInvoiceEmail — the welcome email. For a FREE plan it is sent
// at sign-up; for a PAID plan it is sent only after Stripe confirms payment
// and then doubles as the payment receipt. It always carries the activation
// (set-password) link, with plain step-by-step instructions.
//
// sendPaymentReceiptEmail — an existing workspace paid for a plan (e.g.
// Free -> Standard upgrade): receipt and subscription details, no invite.
//
// Both never throw: they return whether the email was sent and the raw
// reason when it wasn't, so callers can notify Super-Admins (an earlier
// version swallowed failures and left customers stranded).
import type { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getPlatformSmtp } from './smtp.ts'

const PRODUCT_WEBSITE = 'www.digitracker.co'
const APP_URL = 'https://digitracker-app.digi5y.co'
const BRAND = '#570861'

type Admin = ReturnType<typeof createClient>
type SendResult = { sent: boolean; error: string | null }

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function row(label: string, value: string): string {
  return `<tr><td style="padding:7px 0;color:#64748b;">${escapeHtml(label)}</td>`
    + `<td style="padding:7px 0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(value)}</td></tr>`
}

function button(href: string, label: string): string {
  return `<p style="text-align:center;margin:28px 0;">
    <a href="${escapeHtml(href)}" style="background:${BRAND};color:#fff;text-decoration:none;padding:13px 30px;border-radius:8px;font-weight:600;display:inline-block;">${escapeHtml(label)}</a>
  </p>`
}

function shell(body: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#334155;font-size:14px;line-height:1.55;">
    ${body}
    <p style="font-size:12px;color:#94a3b8;margin-top:28px;border-top:1px solid #e2e8f0;padding-top:14px;">
      DIGITRACKER by DIGI5Y · ${PRODUCT_WEBSITE}<br>
      Questions about your subscription? Just reply to this email.
    </p>
  </div>`
}

export interface PaidDetails {
  amountPaid: string
  billingCycle: 'monthly' | 'annual'
  nextBillingDate: string | null
  receiptUrl: string | null
  receiptNumber: string | null
}

export interface InviteEmailInfo {
  companyName: string
  adminName: string
  adminEmail: string
  planName: string
  priceForEmail: string
  trialStartsAt: string | null
  trialEndsAt: string | null
  inviteLink: string | null
  workspaceCode?: string
  paid?: PaidDetails
}

function receiptRows(info: {
  planName: string
  companyName: string
  workspaceCode?: string
  priceForEmail: string
  paid?: PaidDetails
  trialStartsAt?: string | null
  trialEndsAt: string | null
}): string {
  const rows = [
    row('Product', 'DIGITRACKER'),
    row('Plan', `${info.planName}${info.paid ? ` (${info.paid.billingCycle === 'annual' ? 'Annual' : 'Monthly'})` : ''}`),
    row('Company', info.companyName),
  ]
  if (info.workspaceCode) rows.push(row('Workspace code', info.workspaceCode))
  rows.push(row('Price', info.priceForEmail))
  if (info.paid) {
    rows.push(row('Amount paid today', info.paid.amountPaid))
    if (info.paid.receiptNumber) rows.push(row('Receipt no.', info.paid.receiptNumber))
    if (info.paid.nextBillingDate) rows.push(row('Next billing date', fmtDate(info.paid.nextBillingDate)))
  }
  if (info.trialStartsAt && info.trialEndsAt) {
    rows.push(row('Free trial', `${fmtDate(info.trialStartsAt)} – ${fmtDate(info.trialEndsAt)}`))
  } else if (info.trialEndsAt) {
    rows.push(row('Free trial ends', fmtDate(info.trialEndsAt)))
  }
  return `<table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;">${rows.join('')}</table>`
}

function receiptLink(paid?: PaidDetails): string {
  if (!paid?.receiptUrl) return ''
  return `<p style="font-size:13px;">Your official Stripe invoice and receipt: <a href="${escapeHtml(paid.receiptUrl)}" style="color:${BRAND};">view or download</a>.</p>`
}

export async function sendInviteAndInvoiceEmail(admin: Admin, info: InviteEmailInfo): Promise<SendResult> {
  try {
    const { smtp, error } = await getPlatformSmtp(admin)
    if (!smtp) return { sent: false, error }
    const { client, from } = smtp

    const isPaid = Boolean(info.paid)
    const subject = isPaid
      ? `Payment received — activate your DIGITRACKER account (${info.planName})`
      : `Welcome to DIGITRACKER — activate your account (${info.planName} plan)`
    const intro = isPaid
      ? `Thank you — your payment was successful and your <strong>${escapeHtml(info.planName)}</strong> subscription for <strong>${escapeHtml(info.companyName)}</strong> is active. This email is your receipt and your account activation link.`
      : `Welcome to <strong>DIGITRACKER</strong>! Your <strong>${escapeHtml(info.planName)}</strong> workspace for <strong>${escapeHtml(info.companyName)}</strong> is ready.`

    const steps = `
      <p style="font-weight:700;color:#0f172a;margin:22px 0 6px;">Set up your password (one time)</p>
      <ol style="padding-left:20px;margin:0;">
        <li>Click <strong>Set my password</strong> below.</li>
        <li>Choose a password for <strong>${escapeHtml(info.adminEmail)}</strong> and save it.</li>
        <li>Sign in at <a href="${APP_URL}" style="color:${BRAND};">${APP_URL.replace('https://', '')}</a> with your email and new password.</li>
      </ol>`

    const activation = info.inviteLink
      ? `${button(info.inviteLink, 'Set my password →')}
         <p style="font-size:12px;color:#64748b;">This link is for you only and expires for security. If it has expired, go to the sign-in page, click <strong>Forgot password?</strong> and enter ${escapeHtml(info.adminEmail)} to get a new one.<br>
         Button not working? Copy this link into your browser:<br><a href="${escapeHtml(info.inviteLink)}" style="color:${BRAND};word-break:break-all;">${escapeHtml(info.inviteLink)}</a></p>`
      : `<p>To set your password, go to <a href="${APP_URL}/#/login" style="color:${BRAND};">the sign-in page</a>, click <strong>Forgot password?</strong> and enter ${escapeHtml(info.adminEmail)}.</p>`

    await client.send({
      from,
      to: info.adminEmail,
      subject,
      content: 'auto',
      html: shell(`
        <p>Hi ${escapeHtml(info.adminName)},</p>
        <p>${intro}</p>
        ${receiptRows(info)}
        ${receiptLink(info.paid)}
        ${steps}
        ${activation}
      `),
    })
    await client.close()
    return { sent: true, error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('sendInviteAndInvoiceEmail failed:', err)
    return { sent: false, error: message }
  }
}

export interface PaymentReceiptInfo {
  toEmail: string
  adminName: string
  companyName: string
  planName: string
  workspaceCode: string
  amountPaid: string
  priceForEmail: string
  billingCycle: 'monthly' | 'annual'
  nextBillingDate: string | null
  trialEndsAt: string | null
  receiptUrl: string | null
  receiptNumber: string | null
}

export async function sendPaymentReceiptEmail(admin: Admin, info: PaymentReceiptInfo): Promise<SendResult> {
  try {
    const { smtp, error } = await getPlatformSmtp(admin)
    if (!smtp) return { sent: false, error }
    const { client, from } = smtp

    const paid: PaidDetails = {
      amountPaid: info.amountPaid,
      billingCycle: info.billingCycle,
      nextBillingDate: info.nextBillingDate,
      receiptUrl: info.receiptUrl,
      receiptNumber: info.receiptNumber,
    }
    await client.send({
      from,
      to: info.toEmail,
      subject: `Payment received — your DIGITRACKER ${info.planName} plan is active`,
      content: 'auto',
      html: shell(`
        <p>Hi ${escapeHtml(info.adminName)},</p>
        <p>Thank you — your payment was successful. <strong>${escapeHtml(info.companyName)}</strong> is now on the <strong>${escapeHtml(info.planName)}</strong> plan, and the new limits apply right away.</p>
        ${receiptRows({ ...info, paid, trialStartsAt: null })}
        ${receiptLink(paid)}
        <p>You can change your plan, update your card or download invoices any time in <strong>Settings → Subscription → Manage Billing</strong>.</p>
        ${button(`${APP_URL}/#/settings?tab=subscription`, 'Open DIGITRACKER →')}
      `),
    })
    await client.close()
    return { sent: true, error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('sendPaymentReceiptEmail failed:', err)
    return { sent: false, error: message }
  }
}
