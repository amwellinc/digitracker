import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getPlatformSmtp } from '../_shared/smtp.ts'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  })
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function amount(value: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value)
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing authorization header' }, 401)

  let body: { run_id?: string; resend?: boolean }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  if (!body.run_id || !/^[0-9a-f-]{36}$/i.test(body.run_id)) {
    return json({ error: 'A valid payroll run ID is required.' }, 400)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user: authUser }, error: authError } = await callerClient.auth.getUser()
  if (authError || !authUser?.email) return json({ error: 'Invalid session' }, 401)

  const admin = createClient(supabaseUrl, serviceKey)
  const { data: caller, error: callerError } = await admin
    .from('users')
    .select('role, status')
    .ilike('email', authUser.email)
    .maybeSingle()
  if (callerError) return json({ error: callerError.message }, 500)
  if (!caller || caller.status !== 'active' || !['Admin', 'Manager', 'Super-Admin'].includes(caller.role)) {
    return json({ error: 'Only active Admins and Managers can send staff payslips.' }, 403)
  }

  const { data: run, error: runError } = await callerClient
    .from('payroll_runs')
    .select('*, user:users!payroll_runs_user_id_fkey(name, email, sub_account)')
    .eq('id', body.run_id)
    .maybeSingle()
  if (runError) return json({ error: runError.message }, 500)
  if (!run?.user?.email) return json({ error: 'Payroll record or employee email was not found.' }, 404)
  if (run.payment_status !== 'paid' || !run.paid_at || !run.payment_mode) {
    return json({ error: 'Payslips can only be sent after payment is recorded.' }, 409)
  }
  if (run.payslip_sent_at && !body.resend) {
    return json({ sent: true, already_sent: true, sent_at: run.payslip_sent_at })
  }
  if (!/^[A-Z]{3}$/.test(run.currency)) return json({ error: 'Payroll currency is invalid.' }, 422)

  const { data: account, error: accountError } = await admin
    .from('sub_accounts')
    .select('company_name')
    .eq('code', run.user.sub_account)
    .maybeSingle()
  if (accountError) return json({ error: accountError.message }, 500)

  const { smtp, error: smtpError } = await getPlatformSmtp(admin)
  if (!smtp) return json({ error: smtpError ?? 'Email delivery is unavailable.' }, 503)

  const fmt = (value: number) => escapeHtml(amount(Number(value), run.currency))
  const rows = [
    ['Gross salary', run.gross_salary_desc, run.gross_salary],
    ['Overtime', run.overtime_desc, run.overtime_amount],
    ['Incentive', run.incentive_desc, run.incentive_amount],
    ['Commission', run.commission_desc, run.commission_amount],
    ['CPF', run.cpf_desc, -run.cpf_amount],
    ['Insurance', run.insurance_desc, -run.insurance_amount],
    [run.other_deduction_desc || 'Other deduction', '', -run.other_deduction_amount],
  ].filter(([, , value]) => Number(value) !== 0)
  const lineItems = rows.map(([label, description, value]) => `
    <tr>
      <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;">
        ${escapeHtml(String(label))}${description ? `<br><span style="color:#6b7280;font-size:12px;">${escapeHtml(String(description))}</span>` : ''}
      </td>
      <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap;">
        ${Number(value) < 0 ? '−' : ''}${fmt(Math.abs(Number(value)))}
      </td>
    </tr>`).join('')

  const client = smtp.client
  const sentAt = new Date().toISOString()
  try {
    await client.send({
      from: smtp.from,
      to: run.user.email,
      subject: `Paid payslip — ${new Date(run.payment_date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`,
      content: 'auto',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;color:#111827;">
          <h1 style="font-size:20px;margin-bottom:4px;">${escapeHtml(account?.company_name || run.user.sub_account)}</h1>
          <p style="color:#6b7280;margin-top:0;">Paid payslip</p>
          <p>Hello ${escapeHtml(run.user.name)},</p>
          <p>Your payment has been recorded. Here is your payslip for ${escapeHtml(run.payment_date)}.</p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <tr><td style="padding:6px 0;color:#6b7280;">Employee</td><td style="text-align:right;">${escapeHtml(run.user.name)} (${escapeHtml(run.user.email)})</td></tr>
            <tr><td style="padding:6px 0;color:#6b7280;">Payment date</td><td style="text-align:right;">${escapeHtml(run.payment_date)}</td></tr>
            <tr><td style="padding:6px 0;color:#6b7280;">Paid at</td><td style="text-align:right;">${escapeHtml(new Date(run.paid_at).toLocaleString('en-GB', { timeZone: 'UTC', timeZoneName: 'short' }))}</td></tr>
            <tr><td style="padding:6px 0;color:#6b7280;">Payment method</td><td style="text-align:right;">${escapeHtml(run.payment_mode)}</td></tr>
            ${run.payment_reference ? `<tr><td style="padding:6px 0;color:#6b7280;">Reference</td><td style="text-align:right;">${escapeHtml(run.payment_reference)}</td></tr>` : ''}
          </table>
          <h2 style="font-size:15px;margin-top:24px;">Pay breakdown (${escapeHtml(run.currency)})</h2>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">${lineItems}</table>
          <p style="font-size:16px;font-weight:bold;text-align:right;padding-top:12px;border-top:2px solid #7c3aed;">
            Net pay: ${fmt(run.net_pay)}
          </p>
          <p style="font-size:12px;color:#6b7280;margin-top:24px;">
            Keep this email for your records. Sign in to DIGITRACKER to view or print the full payslip.
          </p>
        </div>`,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Email delivery failed.'
    console.error('send-payslip-email: SMTP delivery failed', body.run_id, message)
    try { await client.close() } catch (closeError) {
      console.error('send-payslip-email: SMTP close failed', closeError)
    }
    return json({ error: message }, 502)
  }
  try {
    await client.close()
  } catch (closeError) {
    console.error('send-payslip-email: SMTP close failed', closeError)
  }

  const { error: updateError } = await admin
    .from('payroll_runs')
    .update({ payslip_sent_at: sentAt })
    .eq('id', run.id)
  if (updateError) {
    console.error('send-payslip-email: email sent but delivery timestamp failed to save', run.id, updateError)
    return json({ error: 'Email was sent, but its delivery status could not be saved.' }, 500)
  }

  return json({ sent: true, sent_at: sentAt })
})
