import type { GuideChapter } from '../guideTypes'

export const adminFeatures: GuideChapter = {
  id: 'admin-features',
  title: 'Admin: running your workspace',
  audience: ['admin'],
  sections: [
    {
      id: 'admin-overview',
      title: 'Business Overview',
      summary: 'Live team status, pending requests and today’s screenshots.',
      blocks: [
        { kind: 'p', text: 'Business Overview is your home page. Live Team Status shows who is working, on lunch or offline right now, updating in real time. You also see leave requests waiting for approval and the latest screenshots from your whole team.' },
      ],
    },
    {
      id: 'admin-time-review',
      title: 'Time Review and time corrections',
      summary: 'Open sessions, exceptions and correction requests.',
      blocks: [
        { kind: 'list', items: [
          'Open sessions — everyone currently clocked in, their last heartbeat and any exception, such as a very long session or one left open from a previous day.',
          'Correction requests — when someone says their recorded time is wrong, it appears here with their reason. Approve or reject it, with an optional note to the employee.',
        ] },
      ],
    },
    {
      id: 'admin-screenshots',
      title: 'Screenshots and screen-capture alerts',
      summary: 'Proof-of-work captures and what happens if sharing stops.',
      blocks: [
        { kind: 'note', text: 'How long screenshots are kept depends on your plan: 7 days (Free), 30 (Starter), 90 (Business) or 1 year (Professional).' },
        { kind: 'list', items: [
          'While someone is clocked in, a screenshot of the window they share is taken at a random moment every 11–18 minutes.',
          'Open Screenshots to browse by person and date. On the Free plan screenshots are kept for 7 days.',
          'If someone stops sharing, their session is clocked out. If they reload the page, they must resume sharing within 3 minutes or they are clocked out.',
          'If a session is running but no screenshots arrive for 30 minutes, the employee, their Manager and every Admin get a 🚨 alert by notification and email, repeated every 2 hours while it continues.',
        ] },
      ],
    },
    {
      id: 'admin-activity',
      title: 'Activity: active %, idle time, apps and websites',
      summary: 'How engaged your team is during work time.',
      blocks: [
        { kind: 'note', text: 'Activity is on the Starter plan and above.' },
        { kind: 'p', text: 'Open Activity and pick a day. For each person you see hours worked and activity % (time with keyboard or mouse use vs. idle or screen locked), colour-coded: green 70%+, amber 40–69%, red under 40%.' },
        { kind: 'list', items: [
          'Click a name for the 5-minute activity timeline, their idle periods with their answers (“Work — client call” or “Break”), and, if AI insights are on, their top apps and websites with a productive %.',
          '“Not tracked” means the person used a browser without activity detection, or hasn’t clicked Turn on yet.',
          'Idle time is never deducted from pay automatically. Use the answers to start a conversation.',
        ] },
      ],
    },
    {
      id: 'admin-roster',
      title: 'Planning the roster',
      summary: 'Draft, copy, publish, and handle requests.',
      blocks: [
        { kind: 'note', text: 'Planning shifts and shift requests need the Starter plan; late and no-show alerts need Business.' },
        { kind: 'steps', items: [
          'Open Roster. Each row is a person; each column a day of the week. The top row holds Open shifts.',
          'Click + in a cell (or + Add shift) to add a shift: times, unpaid break, role/title, location and notes. An end time earlier than the start runs past midnight.',
          'New shifts are Drafts (dashed outline), visible only to Admins and Managers. Use Copy last week to start from last week’s pattern.',
          'Click Publish week. Staff are notified and see their shifts.',
        ] },
        { kind: 'list', items: [
          'Warnings: ⚠ Overlaps another shift, or ⚠ On approved leave.',
          'Each person’s paid hours for the week are shown under their name.',
          'Staff can ask to pick up an open shift, or to drop or swap their own. Requests appear at the top of Roster. Approve or Reject.',
          'Attendance: clocking in links to that person’s shift. If they are more than 5 minutes late, their Manager and Admins are notified. If they haven’t clocked in 15 minutes after the start (and aren’t on approved leave), a no-show alert goes to them, their Manager and Admins. Everyone gets a reminder about an hour before their shift.',
        ] },
      ],
    },
    {
      id: 'admin-leave',
      title: 'Leave approvals and balances',
      summary: 'Leave & Time Off → Manage Team Leave and Leave Adjustments.',
      blocks: [
        { kind: 'list', items: [
          'Manage Team Leave — approve or reject requests. When rejecting, give a reason (for example “insufficient notice”). The employee is notified either way.',
          'Leave types: Annual, Medical, Time-off, PH/Off-in-Lieu and Other. Time-off over 4 hours automatically becomes Annual Leave.',
          'Leave Adjustments — credit or debit days (full or half day), for example one day Off-in-Lieu for working on a public holiday.',
          'Each person’s annual leave and time-off allowance is set on their user record.',
        ] },
      ],
    },
    {
      id: 'admin-tasks-projects',
      title: 'Tasks and projects',
      summary: 'Assign work, recurring tasks, comments and project spaces.',
      blocks: [
        { kind: 'list', items: [
          'Tasks — create a task with a title, description, due date, attachments and one or more assignees. Make it recurring (daily, weekly, monthly) for routine work. Filter by My Tasks, Assigned, Pending, Overdue, Closed or Archived.',
          'Assignees and the creator can comment on a task. Everyone involved is notified of replies and completion.',
          'Projects — a shared space with its own tasks and files, which can include people from more than one workspace. Members find each project in the sidebar as “PROJECTS-<name>”. Ask DIGI5Y support to set up a new project.',
          'Project members can add teammates, and invite Associates (outside collaborators who see only that project).',
        ] },
      ],
    },
    {
      id: 'admin-kpis',
      title: 'KPIs, duties and daily reports',
      summary: 'Set expectations and review end-of-day reports.',
      blocks: [
        { kind: 'steps', items: [
          'Open KPIs and choose a team member.',
          'Add their Main Duties and Responsibilities, their Daily Check List items, and KPI Metrics (name, target and unit, for example “Calls — 40 — calls/day”).',
          'Each day they tick their checklist and submit an End of the day — Report. Review submissions by Today, Week or History, add Remarks, and award Performance Points.',
        ] },
      ],
    },
    {
      id: 'admin-documents',
      title: 'HR documents',
      summary: 'A confidential file vault per employee.',
      blocks: [
        { kind: 'p', text: 'HR Documents holds contracts, IDs, medical certificates and other files per employee. Search by name, email or phone, open a person and upload a document with a title and optional note. Employees can see and upload their own documents. Managers cannot open team members’ HR documents, to keep them confidential.' },
      ],
    },
    {
      id: 'admin-payroll',
      title: 'Running payroll and payslips',
      summary: 'Generate pay, confirm payment, email payslips.',
      blocks: [
        { kind: 'note', text: 'Payroll is on the Business plan and above.' },
        { kind: 'steps', items: [
          'Go to Settings → Payroll. Check each employee’s salary, additions and deductions (see “Payroll details for each employee”).',
          'Generate payroll for the period. Each record shows Gross, deductions and Net Pay, and stays editable until it is paid.',
          'After you pay the employee, click Confirm payment and enter the payment mode (Bank Transfer, PayNow, Cash, Cheque, etc.) and an optional reference.',
          'The payment is recorded and locked, and the employee is emailed their payslip. They can also view it in their own Payroll tab.',
          'Use Add Payroll Entry for one-off payments such as a bonus, and the export to download payroll reports.',
        ] },
      ],
    },
    {
      id: 'admin-reports-calendar',
      title: 'Reports and calendar',
      summary: 'Hours, attendance and monthly reports.',
      blocks: [
        { kind: 'note', text: 'Reports are on the Business plan and above. The calendar is on every plan.' },
        { kind: 'list', items: [
          'Reports — by Day, Week, Month or a Custom range: hours per team member, attendance breakdown, first-in and last-out, days worked, leave and end-of-day reports (EODR). Open a person for their individual report.',
          'Calendar → All Users (Team) — the Team Attendance Matrix: full day, half day, absent, on leave or holiday for everyone.',
          'Calendar → User Calendar and User Monthly Reports — one person’s month, and monthly attendance totals for the team.',
        ] },
      ],
    },
    {
      id: 'admin-updates',
      title: 'Company updates',
      summary: 'Post announcements to everyone’s Workday page.',
      blocks: [
        { kind: 'p', text: 'Admins can post Company Updates (for example “Office closed for Deepavali”) with optional images, and choose when the post is removed. Posts appear at the top of everyone’s Workday page.' },
      ],
    },
  ],
}
