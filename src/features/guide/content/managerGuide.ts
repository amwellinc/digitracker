import type { GuideChapter } from '../guideTypes'

export const managerGuide: GuideChapter = {
  id: 'manager',
  title: 'Managers: leading your team',
  audience: ['manager'],
  sections: [
    {
      id: 'mgr-daily',
      title: 'Your daily routine',
      summary: 'A five-minute check of your team each day.',
      blocks: [
        { kind: 'steps', items: [
          'Clock in yourself. Managers track their own time like everyone else.',
          'Look at the team row on your Workday page to see who is online, on lunch or offline.',
          'Check 🔔 notifications for late arrivals, no-shows, screen-capture alerts, and leave or shift requests.',
          'Open Activity to see your team’s active % and any idle periods they explained.',
          'Approve pending leave and shift requests.',
          'Review end-of-day reports in KPIs.',
        ] },
        { kind: 'p', text: 'You see your own team: the people who report to you, directly or through managers below you. You don’t see other teams’ activity, screenshots or HR documents.' },
      ],
    },
    {
      id: 'mgr-roster',
      title: 'Roster for your team',
      summary: 'Plan, publish and approve shift changes.',
      blocks: [
        { kind: 'list', items: [
          'In Roster you can add, edit and delete shifts for yourself, your team and open shifts, then Publish week to notify them.',
          'Use Copy last week for repeating patterns. Watch for ⚠ overlap and ⚠ leave warnings.',
          'Shift requests from your team (pick up, drop, swap) appear at the top of Roster. Approve or Reject; the person is notified.',
          'You are alerted when someone in your team clocks in late or misses a shift.',
        ] },
      ],
    },
    {
      id: 'mgr-activity',
      title: 'Activity and screenshots',
      summary: 'Engagement, idle answers and proof-of-work.',
      blocks: [
        { kind: 'list', items: [
          'Activity shows each team member’s active %, a 5-minute timeline and their idle periods. When someone was away, they say whether it was work (with a note such as “client call”) or a break.',
          'Screenshots shows your team’s captures by date.',
          'You get a 🚨 alert if someone in your team is clocked in but no screenshots have arrived for 30 minutes.',
        ] },
        { kind: 'tip', text: 'Treat activity % as a conversation starter, not a verdict. Calls, meetings and reading look “idle” to a computer, which is why people can explain their idle time.' },
      ],
    },
    {
      id: 'mgr-leave',
      title: 'Approving leave',
      summary: 'Leave & Time Off → Manage Team Leave.',
      blocks: [
        { kind: 'p', text: 'Open Leave & Time Off → Manage Team Leave to approve or reject your team’s requests. Give a reason when rejecting. Approved leave shows on the roster and calendar, and stops no-show alerts for those days.' },
      ],
    },
    {
      id: 'mgr-kpis-tasks',
      title: 'KPIs, daily reports and tasks',
      summary: 'Set duties, review EOD reports, assign work.',
      blocks: [
        { kind: 'list', items: [
          'KPIs — review each team member’s daily checklist and End of Day report, add remarks and award Performance Points.',
          'Tasks — assign tasks (one-off or recurring), follow progress, and reply in comments.',
          'Reports — visible to Managers only if your Admin has allowed it.',
          'Payroll — in Settings → Payroll you can manage salary structures, generate payroll and confirm payments for your team. Payslips are emailed to them automatically.',
        ] },
      ],
    },
  ],
}
