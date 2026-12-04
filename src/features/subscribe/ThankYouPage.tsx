import { Link, useSearchParams } from 'react-router-dom'

const PRODUCT_WEBSITE = 'www.digitracker.co'

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

// Shown after sign-up. Paid customers arrive here from Stripe Checkout; their
// account is unlocked by the Stripe webhook, which emails the receipt and the
// set-password link. New customers have no password yet, so this page must
// tell them to use that email rather than send them to a login they can't use.
export function ThankYouPage() {
  const [searchParams] = useSearchParams()
  const code = searchParams.get('code')
  const planName = searchParams.get('planName')
  const isPaid = Boolean(searchParams.get('plan')) && searchParams.get('plan') !== 'free'
  const trialStart = searchParams.get('trialStart')
  const trialEnd = searchParams.get('trialEnd')

  const emailSubject = isPaid
    ? 'Payment received — activate your DIGITRACKER account'
    : 'Welcome to DIGITRACKER — activate your account'

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12" style={{ background: '#fcfaf9' }}>
      <main className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-violet-50 text-3xl flex items-center justify-center mx-auto mb-5" aria-hidden="true">
            {isPaid ? '✅' : '🎉'}
          </div>
          <h1 className="font-heading text-2xl font-extrabold text-slate-900 mb-2">
            {isPaid ? 'Payment successful' : "You're all set!"}
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            {isPaid
              ? `Thank you — your ${planName ?? 'DIGITRACKER'} subscription is active. A payment receipt and your account activation link are on their way to your inbox.`
              : 'Your DIGITRACKER workspace is ready. Your account activation link is on its way to your inbox.'}
          </p>
        </div>

        <section aria-labelledby="next-steps" className="mt-6 rounded-xl bg-violet-50/60 border border-violet-100 p-4">
          <h2 id="next-steps" className="text-sm font-bold text-slate-900 mb-2">Next: set your password</h2>
          <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-700">
            <li>Open the email titled <strong>“{emailSubject}”</strong> (check spam if it isn't there in a few minutes).</li>
            <li>Click <strong>Set my password</strong> and choose a password.</li>
            <li>Sign in with your work email and that password.</li>
          </ol>
        </section>

        <div className="mt-6 text-left rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          <SummaryRow label="Product" value="DIGITRACKER" />
          {planName && <SummaryRow label="Plan" value={planName} />}
          {isPaid && <SummaryRow label="Payment" value="Received" />}
          {code && <SummaryRow label="Workspace code" value={code} mono />}
          {trialStart && trialEnd && (
            <SummaryRow label="Trial period" value={`${fmtDate(trialStart)} – ${fmtDate(trialEnd)}`} />
          )}
          <SummaryRow label="Website" value={PRODUCT_WEBSITE} />
        </div>

        <Link
          to="/login"
          className="mt-7 inline-flex w-full items-center justify-center bg-brand-gradient hover:opacity-95 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-violet-600/30 text-white rounded-lg py-3 text-sm font-semibold transition-all"
          style={{ minHeight: '46px' }}
        >
          I've set my password — Sign in →
        </Link>

        <p className="text-xs text-slate-500 mt-5 text-center leading-relaxed">
          Didn't get the email? On the sign-in page click <strong>Forgot password?</strong> and enter the
          work email you signed up with — we'll send a new set-password link.
        </p>
      </main>
    </div>
  )
}

function SummaryRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between px-4 py-2.5 text-sm">
      <span className="text-slate-400">{label}</span>
      <span className={`font-medium text-slate-800 text-right ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  )
}
