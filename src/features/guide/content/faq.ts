import type { GuideChapter } from '../guideTypes'

export const faq: GuideChapter = {
  id: 'faq',
  title: 'Troubleshooting, privacy and FAQ',
  audience: ['admin', 'manager', 'staff'],
  sections: [
    {
      id: 'faq-share',
      title: '“Please share the browser window, not a tab or your entire screen”',
      summary: 'Pick the Window option when sharing.',
      blocks: [
        { kind: 'p', text: 'In the sharing dialog, choose the Window option (not Chrome Tab or Entire Screen), select your browser window and click Share. Then click Clock In again.' },
      ],
    },
    {
      id: 'faq-clocked-out',
      title: 'I was clocked out on my own',
      summary: 'Sharing stopped, or the session went quiet.',
      blocks: [
        { kind: 'list', items: [
          'You stopped screen sharing, or closed the shared window.',
          'You reloaded or opened the app in a new tab and didn’t resume sharing within 3 minutes.',
          'Your browser or computer was closed or asleep for over 20 minutes.',
        ] },
        { kind: 'p', text: 'Clock in again to continue. If your recorded time is now wrong, request a correction in My Timesheet.' },
      ],
    },
    {
      id: 'faq-no-email',
      title: 'I didn’t get my invitation or password email',
      summary: 'Check spam, then use Forgot password.',
      blocks: [
        { kind: 'p', text: 'Check your spam or junk folder. Otherwise, on the sign-in page click “Forgot password?” and enter your work email. Admins can also set a password for someone from Settings → Users & Roles.' },
      ],
    },
    {
      id: 'faq-activity',
      title: 'Activity shows “Not tracked”',
      summary: 'Use Chrome or Edge and click Turn on.',
      blocks: [
        { kind: 'p', text: 'Activity % needs Chrome or Edge, and permission granted once with the Turn on button. In Firefox or Safari, time and screenshots are still recorded, but not activity %.' },
      ],
    },
    {
      id: 'faq-privacy',
      title: 'Privacy: what is and isn’t collected',
      summary: 'Clear limits on monitoring.',
      blocks: [
        { kind: 'list', items: [
          'Collected only while you are clocked in and working: screenshots of the one window you share, whether your keyboard and mouse are in use, and screen lock.',
          'Never collected: what you type, passwords, your other windows, or anything while you are on lunch or clocked out.',
          'Who can see it: you, your Manager (for their own team) and your company’s Admins.',
          'AI labelling of screenshots only happens if your Admin turns it on, and you’re shown a notice when it does.',
          'Your bank details can only be edited by you. HR documents are not visible to Managers.',
        ] },
      ],
    },
    {
      id: 'faq-support',
      title: 'Getting help',
      summary: 'Who to contact.',
      blocks: [
        { kind: 'p', text: 'Team members: ask your Manager or Admin first. They can fix most account questions (roles, managers, working hours, leave balances). Admins: reply to any DIGITRACKER email, or contact DIGI5Y support through digitracker.digi5y.co.' },
      ],
    },
  ],
}
