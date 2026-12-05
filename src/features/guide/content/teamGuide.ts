import type { GuideChapter } from '../guideTypes'

export const teamGuide: GuideChapter = {
  id: 'team',
  title: 'Team members: your workday',
  audience: ['staff'],
  sections: [
    {
      id: 'team-clock-in',
      title: 'Clocking in (and sharing your screen)',
      summary: 'Start your day: Clock In, then share your work window.',
      blocks: [
        { kind: 'steps', items: [
          'Open Time Tracking (your Workday page) and click Clock In.',
          'Your browser asks what to share. Choose “Window” and pick the browser window you work in, then click Share. Sharing a single tab or your entire screen is not accepted.',
          'You are now Online. Your shift for today, if you have one, shows at the top of the page.',
        ] },
        { kind: 'note', text: 'Keep that window shared all day. If you stop sharing, you are clocked out. If you reload the page, a banner asks you to “Resume screen sharing” — do it within 3 minutes or you will be clocked out.' },
      ],
    },
    {
      id: 'team-breaks',
      title: 'Lunch and clocking out',
      summary: 'Start Lunch, End Lunch, Clock Out.',
      blocks: [
        { kind: 'list', items: [
          'Click Start Lunch when you go on your break and End Lunch when you’re back. Lunch time isn’t counted as work.',
          'Click Clock Out at the end of your day. Your hours for the day are added up on the Workday page and in My Timesheet.',
          'Forgot to clock out? A session with no sign of your browser for over 20 minutes is closed automatically. If the recorded time is wrong, request a correction (see “Your timesheet”).',
        ] },
      ],
    },
    {
      id: 'team-screenshots',
      title: 'What screenshots capture',
      summary: 'Only the window you share, every 11–18 minutes.',
      blocks: [
        { kind: 'list', items: [
          'A screenshot of the window you shared is taken at a random moment every 11–18 minutes while you are clocked in. Nothing is captured on lunch or after you clock out.',
          'Only the shared window is captured, never your other windows or your full screen.',
          'You can see your own screenshots under Time Tracking → Screenshots. Your Admin and Manager can see them too.',
          'If screenshots stop saving (for example a connection problem), a red message tells you. If no screenshots arrive for 30 minutes, you and your manager are alerted.',
        ] },
      ],
    },
    {
      id: 'team-activity',
      title: 'Activity detection and “Were you working?”',
      summary: 'Turn it on once; explain time away from the keyboard.',
      blocks: [
        { kind: 'steps', items: [
          'The first time you clock in on Chrome or Edge, a purple banner asks you to “Turn on activity detection”. Click Turn on, then Allow.',
          'DIGITRACKER now notes whether you are using your keyboard and mouse anywhere on your computer, or whether the screen is locked. It never records what you type.',
          'If you are away longer than your company’s limit (usually 5 minutes), you’re asked on return: “You were away for N min — was this work time?” Choose Yes, I was working (add a note such as “phone call”) or No, it was a break.',
        ] },
        { kind: 'tip', text: 'Blocked by mistake? Click the lock icon in the address bar, set “Device use” to Allow, and reload.' },
        { kind: 'p', text: 'If your company has turned on AI insights, a notice tells you so. The app or website shown in each screenshot (for example “Google Docs”) is labelled for activity reports.' },
      ],
    },
    {
      id: 'team-roster',
      title: 'Your roster and shift changes',
      summary: 'See your shifts, pick up open shifts, drop or swap.',
      blocks: [
        { kind: 'list', items: [
          'Open Roster to see the published roster for the week. Your row is highlighted, and your shift for today also shows on your Workday page.',
          'You get a notification when your roster is published, and a reminder about an hour before each shift.',
          'Open shift you’d like? Click it and Send request. Can’t make your shift? Click it and choose Swap with a coworker or Drop it. Your manager approves before anything changes, and you can Withdraw a request while it’s pending.',
          'Clock in on time. Clocking in more than 5 minutes after your shift starts is recorded as late, and not clocking in at all alerts your manager.',
        ] },
      ],
    },
    {
      id: 'team-timesheet',
      title: 'Your timesheet and time corrections',
      summary: 'My Timesheet: check your hours, request a fix.',
      blocks: [
        { kind: 'steps', items: [
          'Open My Timesheet to see each day’s clock-in, clock-out and recorded time.',
          'If something is wrong, click Review on that day, enter the correct time and describe what was recorded incorrectly.',
          'Your Admin approves or rejects it, and you’re notified.',
        ] },
      ],
    },
    {
      id: 'team-leave',
      title: 'Requesting leave',
      summary: 'Leave & Time Off → My Leave.',
      blocks: [
        { kind: 'steps', items: [
          'Open Leave & Time Off and click to request leave.',
          'Choose the Leave Type (Annual, Medical, Time-off, PH/Off-in-Lieu or Other), the dates, and a short reason. Attach a document if needed, such as a medical certificate.',
          'Submit. Your manager is notified, and you’re notified when it’s approved or rejected.',
        ] },
        { kind: 'list', items: [
          'My Leave shows your remaining balance, leave history and any adjustments, such as a day in lieu.',
          'Time-off of more than 4 hours automatically counts as Annual Leave.',
        ] },
      ],
    },
    {
      id: 'team-tasks-kpis',
      title: 'Tasks, KPIs and your daily report',
      summary: 'Do your tasks, tick your checklist, submit your EOD report.',
      blocks: [
        { kind: 'list', items: [
          'Tasks — see tasks assigned to you, comment, attach files and mark them done. Overdue tasks are highlighted.',
          'KPIs — your duties, daily checklist and targets. Tick the checklist through the day.',
          'End of Day — Report: before you clock out, list what you did today (at least 3 items recommended). Your manager reviews it and may add remarks.',
        ] },
      ],
    },
    {
      id: 'team-profile-pay',
      title: 'Profile, bank details, documents and payslips',
      summary: 'Settings: keep your details up to date.',
      blocks: [
        { kind: 'list', items: [
          'Settings → Profile — photo, phone, address and emergency contact. Your manager, department and working hours are set by your Admin.',
          'Settings → Bank Details — only you can edit your bank details. Payroll uses them to pay you.',
          'Settings → Payroll — your payslips. You’re also emailed a payslip when your pay is confirmed.',
          'Settings → Security — change your password. Settings → Appearance — Light, Dark or System theme.',
          'HR Documents — your contracts and documents, and a place to upload files your Admin asks for.',
        ] },
      ],
    },
  ],
}
