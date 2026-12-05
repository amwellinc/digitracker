import type { GuideChapter } from '../guideTypes'

export const adminSetup: GuideChapter = {
  id: 'admin-setup',
  title: 'Admin: set up your workspace',
  audience: ['admin'],
  sections: [
    {
      id: 'setup-checklist',
      title: 'Setup checklist (about 15 minutes)',
      summary: 'The order to set things up in.',
      blocks: [
        { kind: 'steps', items: [
          'Company details, timezone and branding — Settings → Account.',
          'Departments / teams — Settings → Departments.',
          'Add your people and choose their roles and managers — Settings → Users & Roles.',
          'Public holidays — Calendar → Add Public Holiday.',
          'Payroll details for each employee — Settings → Payroll.',
          'Activity settings (idle timeout, optional AI insights) — Activity page.',
          'Your first roster — Roster.',
          'KPIs, duties and the daily checklist for each person — KPIs.',
          'Optional: connect the DIGI5Y CRM — Settings → DIGI5Y-CRM Integration.',
        ] },
      ],
    },
    {
      id: 'setup-account',
      title: 'Company details, timezone and branding',
      summary: 'Settings → Account.',
      blocks: [
        { kind: 'steps', items: [
          'Go to Settings and open the Account tab.',
          'Enter your Company Name and Country.',
          'Choose your Timezone. This sets the business day: when “today” starts, when sessions roll over at midnight, and the times shown on rosters and reports.',
          'Upload your logo (PNG, JPG or SVG, up to 2 MB) and pick a workspace accent colour. Everyone in your workspace sees your branding.',
        ] },
        { kind: 'note', text: 'Set the timezone before your team starts clocking in. Changing it later changes how past days are grouped in reports.' },
      ],
    },
    {
      id: 'setup-departments',
      title: 'Departments and teams',
      summary: 'Group people and assign one or more Managers per team.',
      blocks: [
        { kind: 'steps', items: [
          'Go to Settings → Departments and click to add a department (for example “Customer Support”).',
          'Assign the Manager(s) for that team. A department can have more than one Manager.',
          'Assign people to the department from Settings → Users & Roles.',
        ] },
      ],
    },
    {
      id: 'setup-users',
      title: 'Adding people and choosing roles',
      summary: 'Settings → Users & Roles: invite, set role, manager and working hours.',
      blocks: [
        { kind: 'steps', items: [
          'Go to Settings → Users & Roles and click Add User.',
          'Enter their full name and work email, choose a Role (Admin, Manager or Staff), their Manager, Department, Country and job title (“Appointed As”).',
          'Set their usual Clock-in and Clock-out times. These are used for lateness and attendance reports.',
          'Save. They receive an email to set their password. If it doesn’t arrive, use Set Password from the user’s row, or ask them to use “Forgot password?”.',
        ] },
        { kind: 'list', items: [
          'Free workspaces can have up to 5 users; on paid plans you can add as many users as you pay for (see “Plans, users and billing”). The page shows “X of Y seats used”.',
          'The Country on each person decides which public holidays apply to them.',
          'Tick “Allow Managers to view Reports” if your Managers should see attendance and hours reports.',
        ] },
      ],
    },
    {
      id: 'setup-suspend',
      title: 'Suspending and removing people',
      summary: 'Suspend first; delete only when you’re sure.',
      blocks: [
        { kind: 'list', items: [
          'Suspend — the person can no longer sign in, but all their records stay for you to review. Use this when someone leaves.',
          'Delete — only possible for a suspended account. DIGITRACKER first saves an archive file of their records, which you can download from Settings → Archive.',
        ] },
      ],
    },
    {
      id: 'setup-holidays',
      title: 'Public holidays',
      summary: 'Calendar → Add Public Holiday.',
      blocks: [
        { kind: 'steps', items: [
          'Open Calendar and click Add Public Holiday.',
          'Enter the date and name (for example “National Day”).',
          'Staff see the holiday on their Workday page (“Today is a public holiday. No clock-in is required.”) and in their calendar.',
        ] },
      ],
    },
    {
      id: 'setup-payroll',
      title: 'Payroll details for each employee',
      summary: 'Settings → Payroll: gross salary, additions and deductions.',
      blocks: [
        { kind: 'note', text: 'Payroll and payslips are on the Business plan and above.' },
        { kind: 'steps', items: [
          'Go to Settings → Payroll and pick the employee.',
          'Enter their Gross Salary and Currency.',
          'Toggle on any Additions that apply (for example overtime, commission, incentive) and Deductions (for example CPF/EPF contribution, insurance). Each has an amount and a description.',
          'The Estimated Net Pay updates as you go. Save.',
        ] },
        { kind: 'note', text: 'DIGITRACKER calculates pay from the figures you enter. Check statutory contributions (CPF, EPF/SOCSO, SSS etc.) with your accountant.' },
      ],
    },
    {
      id: 'setup-activity',
      title: 'Activity settings',
      summary: 'Idle timeout, AI app & website insights, keyword rules.',
      blocks: [
        { kind: 'note', text: 'Activity % needs the Starter plan or above; AI app & website insights need Professional.' },
        { kind: 'steps', items: [
          'Open Activity from the sidebar and scroll to Activity settings.',
          'Set “Ask about idle time after” (default 5 minutes). When someone is away from their keyboard and mouse this long, they are asked on return whether it was work or a break.',
          'Optional: turn on “AI app & website insights” to label the app or website in each screenshot (for example Google Docs, YouTube) and whether it looks like work.',
          'Optional: list apps or websites that are always productive or always unproductive. These override the AI.',
        ] },
        { kind: 'note', text: 'AI insights send screenshots to our AI provider (Anthropic) for labelling, and are off by default. Check your local privacy rules (such as PDPA) and tell your staff before turning them on. Staff see a notice while it is on.' },
      ],
    },
    {
      id: 'setup-subscription',
      title: 'Plans, users and billing',
      summary: 'Settings → Subscription: choose a plan, set your team size, manage billing.',
      blocks: [
        { kind: 'list', items: [
          'Free — up to 5 users: time tracking, screenshots (kept 7 days), leave, tasks, KPIs, HR documents, and viewing the roster.',
          'Starter — $19/month with 10 users included, +$3 per extra user: adds activity %, idle check-ins and shift rostering. Screenshots kept 30 days.',
          'Business — $49/month with 10 users included, +$5 per extra user: adds late and no-show alerts, payroll and payslips, reports, branding and the CRM integration. Screenshots kept 90 days.',
          'Professional — $99/month with 10 users included, +$8 per extra user: adds AI app and website insights and priority support. Screenshots kept 1 year.',
          'Annual billing saves 20%. Prices are also shown in local currencies. More than 200 users? Contact us for Enterprise pricing.',
        ] },
        { kind: 'steps', items: [
          'Go to Settings → Subscription, choose Monthly or Annual, and set your Team size. Each plan card shows the price for that many users.',
          'Click Upgrade and pay securely with Stripe. You return to the Subscription tab with a “Payment received” message, and a receipt is emailed to you.',
          'To add or remove users later, use “Users on your plan” and click Update users. Stripe adjusts your next invoice for the change.',
          'Use Manage Billing to change plan, update your card or download invoices.',
        ] },
        { kind: 'tip', text: 'A feature that isn’t in your plan shows a short explanation and a “See plans & upgrade” button. Screenshots older than your plan’s history are hidden, not deleted, and reappear if you upgrade.' },
      ],
    },
    {
      id: 'setup-crm',
      title: 'DIGI5Y CRM integration (optional)',
      summary: 'Settings → DIGI5Y-CRM Integration.',
      blocks: [
        { kind: 'p', text: 'Connect your DIGI5Y CRM (GoHighLevel) account to sync contacts and events into DIGITRACKER. Open the tab, click connect and approve access in the CRM. The tab then shows Connected, the scopes granted and recently synced contacts.' },
        { kind: 'p', text: 'If your workspace has the Data Agent add-on, Data Agent appears in the sidebar. It helps you import spreadsheets into the CRM, matching your columns to CRM fields for you to review before anything is written.' },
      ],
    },
  ],
}
