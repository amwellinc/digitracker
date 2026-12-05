import type { GuideChapter } from '../guideTypes'

export const gettingStarted: GuideChapter = {
  id: 'getting-started',
  title: 'Getting started',
  audience: ['admin', 'manager', 'staff'],
  sections: [
    {
      id: 'welcome',
      title: 'Welcome to DIGITRACKER',
      summary: 'What DIGITRACKER does and who uses it.',
      blocks: [
        { kind: 'p', text: 'DIGITRACKER is one place to run your remote and on-site team: time tracking with screenshot proof-of-work, activity %, shift rostering, leave, tasks, KPIs and daily reports, HR documents, payroll and payslips.' },
        { kind: 'p', text: 'Your company has its own private workspace. People only ever see data from their own workspace, and each role sees only what it needs.' },
      ],
    },
    {
      id: 'roles',
      title: 'Roles: Admin, Manager and Team member',
      summary: 'What each role can see and do.',
      blocks: [
        { kind: 'list', items: [
          'Admin — the business owner or HR lead. Sets up the workspace, adds people, approves leave and time corrections, runs payroll, sees every report and screenshot.',
          'Manager — leads a team. Sees their own team’s live status, screenshots and activity, approves team leave and shift requests, plans the team roster, reviews KPIs. Reports are visible only if an Admin allows it.',
          'Team member (Staff) — clocks in and out, shares their work window for screenshots, sees their roster, requests leave, works on tasks, submits daily reports and sees their own payslips.',
          'Associate — an outside collaborator invited to a single project. They see that project only, nothing else in your workspace.',
        ] },
        { kind: 'tip', text: 'This guide shows the chapters for your role. Admins can switch the view to see what Managers and Team members see.' },
      ],
    },
    {
      id: 'first-sign-in',
      title: 'Signing in for the first time',
      summary: 'Set your password from the invitation email, then sign in.',
      blocks: [
        { kind: 'steps', items: [
          'Open the email “Welcome to DIGITRACKER — activate your account” (or the invitation your Admin sent). Check spam if you can’t find it.',
          'Click “Set my password” and choose a password of at least 8 characters.',
          'Go to digitracker-app.digi5y.co, enter your work email and password, and click Sign In.',
        ] },
        { kind: 'p', text: 'You can also sign in without a password: click “Sign in with magic link”, enter your work email, and click the link we email you.' },
        { kind: 'tip', text: 'Forgot your password, or your link expired? On the sign-in page click “Forgot password?”, enter your work email and we’ll send a new link.' },
        { kind: 'note', text: 'If you see “Your account has been suspended”, contact your Admin. If you see “Payment for this workspace has not been completed”, the person who signed up needs to finish checkout.' },
      ],
    },
    {
      id: 'navigation',
      title: 'Finding your way around',
      summary: 'Sidebar, top bar, notifications and this guide.',
      blocks: [
        { kind: 'list', items: [
          'Left sidebar — every page you have access to. On a phone, tap ☰ to open it.',
          'Top bar — your clock status (Online / On Lunch / Offline), 🔔 notifications, 📘 Guide (this manual), and your profile menu.',
          'Notifications — leave decisions, task updates, shift reminders, screen-capture alerts and more. Click one to mark it read.',
          'Settings — your profile, password, theme (Light / Dark / System), bank details and payslips. Admins also see the workspace settings.',
        ] },
      ],
    },
    {
      id: 'browsers',
      title: 'Supported browsers and devices',
      summary: 'Use Chrome or Edge on a computer for full tracking.',
      blocks: [
        { kind: 'list', items: [
          'Clocking in needs screen sharing, which works in Chrome, Edge or Firefox on a desktop or laptop.',
          'Activity % (active vs. idle time) needs Google Chrome or Microsoft Edge.',
          'Phones and tablets can be used to check the roster, leave, tasks, notifications and payslips.',
        ] },
      ],
    },
  ],
}
