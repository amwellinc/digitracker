import { lazy, Suspense } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { LoginPage } from '@/features/auth/LoginPage'
import { AdminLoginPage } from '@/features/auth/AdminLoginPage'
import { SubscribePage } from '@/features/subscribe/SubscribePage'
import { ThankYouPage } from '@/features/subscribe/ThankYouPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { AuthGuard } from '@/features/auth/AuthGuard'
import { Layout } from './Layout'
import { AssociateLayout } from './AssociateLayout'
import { GHLInstallPage } from '@/features/ghl/GHLInstallPage'
import { GHLConnectedPage } from '@/features/ghl/GHLConnectedPage'
import { PrivacyPolicyPage } from '@/features/legal/PrivacyPolicyPage'
import { TermsOfServicePage } from '@/features/legal/TermsOfServicePage'
import { ProjectGuard } from '@/features/projects/ProjectGuard'
import { useAuth } from '@/hooks/useAuth'
import { useReportsAccess } from '@/hooks/useReportsAccess'
import { PlanGate } from '@/components/PlanGate'
import { useDataAgentAccess } from '@/hooks/useDataAgentAccess'

const TimeTrackingPage = lazy(() =>
  import('@/features/time-tracking/TimeTrackingPage').then(m => ({ default: m.TimeTrackingPage }))
)
const TimesheetPage = lazy(() =>
  import('@/features/time-tracking/TimesheetPage').then(m => ({ default: m.TimesheetPage }))
)
const TimeReviewPage = lazy(() =>
  import('@/features/time-tracking/TimeReviewPage').then(m => ({ default: m.TimeReviewPage }))
)
const ActivityPage = lazy(() =>
  import('@/features/activity/ActivityPage').then(m => ({ default: m.ActivityPage }))
)
const RosterPage = lazy(() =>
  import('@/features/roster/RosterPage').then(m => ({ default: m.RosterPage }))
)
const GuidePage = lazy(() =>
  import('@/features/guide/GuidePage').then(m => ({ default: m.GuidePage }))
)
const BusinessDashboardPage = lazy(() =>
  import('@/features/dashboard/BusinessDashboardPage').then(m => ({ default: m.BusinessDashboardPage }))
)
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then(m => ({ default: m.SettingsPage }))
)
const CalendarPage = lazy(() =>
  import('@/features/calendar/CalendarPage').then(m => ({ default: m.CalendarPage }))
)
const LeavePage = lazy(() =>
  import('@/features/leave/LeavePage').then(m => ({ default: m.LeavePage }))
)
const ScreenshotsPage = lazy(() =>
  import('@/features/screenshots/ScreenshotsPage').then(m => ({ default: m.ScreenshotsPage }))
)
const TasksPage = lazy(() =>
  import('@/features/tasks/TasksPage').then(m => ({ default: m.TasksPage }))
)
const ProjectPage = lazy(() =>
  import('@/features/projects/ProjectPage').then(m => ({ default: m.ProjectPage }))
)
const HRDocumentsPage = lazy(() =>
  import('@/features/documents/HRDocumentsPage').then(m => ({ default: m.HRDocumentsPage }))
)
const KPIsPage = lazy(() =>
  import('@/features/kpis/KPIsPage').then(m => ({ default: m.KPIsPage }))
)
const SuperAdminPage = lazy(() =>
  import('@/features/super-admin/SuperAdminPage').then(m => ({ default: m.SuperAdminPage }))
)
const SubAccountsTab = lazy(() =>
  import('@/features/super-admin/SubAccountsTab').then(m => ({ default: m.SubAccountsTab }))
)
const ProjectsTab = lazy(() =>
  import('@/features/super-admin/ProjectsTab').then(m => ({ default: m.ProjectsTab }))
)
const StripePaymentsTab = lazy(() =>
  import('@/features/super-admin/StripePaymentsTab').then(m => ({ default: m.StripePaymentsTab }))
)
const ReportsPage = lazy(() =>
  import('@/features/reports/ReportsPage').then(m => ({ default: m.ReportsPage }))
)
const DataAgentPage = lazy(() =>
  import('@/features/data-agent/DataAgentPage').then(m => ({ default: m.DataAgentPage }))
)
const MappingReviewPage = lazy(() =>
  import('@/features/data-agent/mapping-review/MappingReviewPage').then(m => ({ default: m.MappingReviewPage }))
)
const DataAgentFolderPage = lazy(() =>
  import('@/features/data-agent/folders/DataAgentFolderPage').then(m => ({ default: m.DataAgentFolderPage }))
)

function Spinner() {
  return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-4 border-violet-600 border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

// Root route: signed-out visitors go straight to Log In (the public marketing
// site and its pricing live only at digitracker.digi5y.co; new sign-ups use
// /#/subscribe). Signed-in users get the app shell (Outlet for nested routes).
function SmartRoot() {
  const { user, loading, isAssociate } = useAuth()
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-ink">
      <div className="w-8 h-8 border-4 border-violet-600 border-t-transparent rounded-full animate-spin" />
    </div>
  )
  if (!user) return <Navigate to="/login" replace />
  return <AuthGuard>{isAssociate ? <AssociateLayout /> : <Layout />}</AuthGuard>
}

// Reports is nav-gated (Admin default, Manager opt-in) — this guard blocks
// direct navigation to the URL for anyone the nav link isn't shown to.
function ReportsRoute() {
  const canView = useReportsAccess()
  if (!canView) return <Navigate to="/" replace />
  return (
    <Suspense fallback={<Spinner />}>
      <PlanGate feature="reports" description="Hours, attendance, first-in / last-out and end-of-day reports for your team by day, week or month.">
        <ReportsPage />
      </PlanGate>
    </Suspense>
  )
}

// Data Agent is nav-gated (entitled sub-account + Admin/Super-Admin/member) —
// this guard blocks direct navigation to the URL for anyone the nav link
// isn't shown to.
function DataAgentRoute({ children }: { children?: React.ReactNode }) {
  const { hasAccess, loading } = useDataAgentAccess()
  // Must not redirect while the async access check is still in flight —
  // hasAccess defaults to false before either Supabase call resolves, so
  // redirecting on that default bounced every user, including ones with
  // real access, back to "/" before the real check ever completed.
  if (loading) return <Spinner />
  if (!hasAccess) return <Navigate to="/" replace />
  return <Suspense fallback={<Spinner />}>{children ?? <DataAgentPage />}</Suspense>
}

export function AppRouter() {
  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        {/* Public routes */}
        <Route path="/login"              element={<LoginPage />} />
        <Route path="/platform-login"     element={<AdminLoginPage />} />
        <Route path="/subscribe"          element={<SubscribePage />} />
        <Route path="/subscribe/thank-you" element={<ThankYouPage />} />
        <Route path="/reset-password"     element={<ResetPasswordPage />} />
        <Route path="/install"         element={<GHLInstallPage />} />
        <Route path="/ghl/callback"    element={<GHLConnectedPage />} />
        <Route path="/ghl/connected"   element={<GHLConnectedPage />} />
        <Route path="/privacy"         element={<PrivacyPolicyPage />} />
        <Route path="/terms"           element={<TermsOfServicePage />} />

        {/* Root: Log In for guests, app shell for authenticated users */}
        <Route
          path="/"
          element={<SmartRoot />}
        >
          <Route
            index
            element={
              <Suspense fallback={<Spinner />}>
                <TimeTrackingPage />
              </Suspense>
            }
          />
          <Route
            path="business"
            element={
              <AuthGuard allowedRoles={['Admin']}>
                <Suspense fallback={<Spinner />}>
                  <BusinessDashboardPage />
                </Suspense>
              </AuthGuard>
            }
          />
          <Route
            path="time-review"
            element={
              <AuthGuard allowedRoles={['Admin']}>
                <Suspense fallback={<Spinner />}>
                  <TimeReviewPage />
                </Suspense>
              </AuthGuard>
            }
          />
          <Route
            path="guide"
            element={
              <Suspense fallback={<Spinner />}>
                <GuidePage />
              </Suspense>
            }
          />
          <Route
            path="roster"
            element={
              <Suspense fallback={<Spinner />}>
                <RosterPage />
              </Suspense>
            }
          />
          <Route
            path="activity"
            element={
              <AuthGuard allowedRoles={['Admin', 'Manager']}>
                <Suspense fallback={<Spinner />}>
                  <ActivityPage />
                </Suspense>
              </AuthGuard>
            }
          />
          <Route
            path="timesheets"
            element={
              <Suspense fallback={<Spinner />}>
                <TimesheetPage />
              </Suspense>
            }
          />
          <Route
            path="calendar"
            element={
              <Suspense fallback={<Spinner />}>
                <CalendarPage />
              </Suspense>
            }
          />
          <Route
            path="screenshots"
            element={
              <Suspense fallback={<Spinner />}>
                <ScreenshotsPage />
              </Suspense>
            }
          />
          <Route
            path="tasks"
            element={
              <Suspense fallback={<Spinner />}>
                <TasksPage />
              </Suspense>
            }
          />
          <Route
            path="projects/:projectId"
            element={
              <ProjectGuard>
                <Suspense fallback={<Spinner />}>
                  <ProjectPage />
                </Suspense>
              </ProjectGuard>
            }
          />
          <Route
            path="leave"
            element={
              <Suspense fallback={<Spinner />}>
                <LeavePage />
              </Suspense>
            }
          />
          <Route
            path="kpis"
            element={
              <Suspense fallback={<Spinner />}>
                <KPIsPage />
              </Suspense>
            }
          />
          <Route
            path="documents"
            element={
              <Suspense fallback={<Spinner />}>
                <HRDocumentsPage />
              </Suspense>
            }
          />
          <Route path="reports" element={<ReportsRoute />} />
          <Route path="data-agent" element={<DataAgentRoute />} />
          <Route path="data-agent/connections/:connectionId" element={<DataAgentRoute><DataAgentFolderPage /></DataAgentRoute>} />
          <Route path="data-agent/migrations/:migrationId" element={<DataAgentRoute><MappingReviewPage /></DataAgentRoute>} />
          <Route
            path="settings"
            element={
              <Suspense fallback={<Spinner />}>
                <SettingsPage />
              </Suspense>
            }
          />
          <Route
            path="platform"
            element={
              <AuthGuard allowedRoles={['Super-Admin']}>
                <Suspense fallback={<Spinner />}>
                  <SuperAdminPage />
                </Suspense>
              </AuthGuard>
            }
          />
          <Route
            path="platform/accounts"
            element={
              <AuthGuard allowedRoles={['Super-Admin']}>
                <Suspense fallback={<Spinner />}>
                  <SubAccountsTab />
                </Suspense>
              </AuthGuard>
            }
          />
          <Route
            path="platform/projects"
            element={
              <AuthGuard allowedRoles={['Super-Admin']}>
                <Suspense fallback={<Spinner />}>
                  <ProjectsTab />
                </Suspense>
              </AuthGuard>
            }
          />
          <Route
            path="platform/payments"
            element={
              <AuthGuard allowedRoles={['Super-Admin']}>
                <Suspense fallback={<Spinner />}>
                  <StripePaymentsTab />
                </Suspense>
              </AuthGuard>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </HashRouter>
  )
}
