import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { ProfileTab } from './ProfileTab'
import { AccountTab } from './AccountTab'
import { AppearanceTab } from './AppearanceTab'
import { UsersTab } from './UsersTab'
import { DepartmentsTab } from './DepartmentsTab'
import { SubscriptionTab } from './SubscriptionTab'
import { SecurityTab } from './SecurityTab'
import { BankDetailsTab } from './BankDetailsTab'
import { PayrollTab } from './PayrollTab'
import { ArchiveTab } from './ArchiveTab'
import { GHLIntegrationTab } from '@/features/ghl/GHLIntegrationTab'
import { PlanGate } from '@/components/PlanGate'

// Data Agent connection setup and team access both live inside Data Agent
// itself now (folder list / folder page), not here — Admin-only project
// creation and token management belong next to the projects they
// configure, not tucked away in a general Settings tab.
type TabId = 'profile' | 'account' | 'appearance' | 'security' | 'bank' | 'payroll' | 'users' | 'departments' | 'subscription' | 'ghl' | 'archive'

const VALID_TAB_IDS: readonly TabId[] = ['profile', 'account', 'appearance', 'security', 'bank', 'payroll', 'users', 'departments', 'subscription', 'ghl', 'archive']

function isTabId(value: string | null): value is TabId {
  return VALID_TAB_IDS.includes(value as TabId)
}

export function SettingsPage() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState<TabId>(isTabId(requestedTab) ? requestedTab : 'profile')

  const isAdmin = user?.role === 'Admin'

  const personalTabs: { id: TabId; label: string }[] = [
    { id: 'profile',    label: 'My Profile' },
    { id: 'appearance', label: 'Appearance' },
    { id: 'security',   label: '🔒 Security' },
    { id: 'bank',       label: '🏦 Bank Details' },
    { id: 'payroll',    label: '💰 Payroll' },
  ]

  const businessTabs: { id: TabId; label: string }[] = [
    { id: 'account',      label: 'Account' },
    { id: 'users',        label: 'Users & Roles' },
    { id: 'departments',  label: 'Departments' },
    { id: 'subscription', label: 'Subscription' },
    { id: 'ghl',          label: '🔗 DIGI5Y-CRM Integration' },
    { id: 'archive',      label: '🗄 Archive' },
  ]

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-500 mt-1">
          Manage your account preferences and user roles.
        </p>
      </div>

      <div className="mb-6">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Personal Settings</p>
        <div className="border-b border-gray-200">
          <nav className="-mb-px flex gap-1 sm:gap-4 overflow-x-auto scrollbar-hide pb-px">
            {personalTabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                  activeTab === tab.id
                    ? 'border-violet-600 text-violet-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {isAdmin && (
        <div className="mb-6">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Business Settings</p>
          <div className="border-b border-gray-200">
            <nav className="-mb-px flex gap-1 sm:gap-4 overflow-x-auto scrollbar-hide pb-px">
              {businessTabs.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                    activeTab === tab.id
                      ? 'border-violet-600 text-violet-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}

      {activeTab === 'profile'      && <ProfileTab />}
      {activeTab === 'account'      && isAdmin && <AccountTab />}
      {activeTab === 'appearance'   && <AppearanceTab />}
      {activeTab === 'security'     && <SecurityTab />}
      {activeTab === 'bank'         && <BankDetailsTab />}
      {activeTab === 'payroll'      && (user?.role === 'Admin' || user?.role === 'Manager'
        ? <PlanGate feature="payroll" description="Set salary structures, generate payroll, confirm payments and email payslips automatically."><PayrollTab /></PlanGate>
        : <PayrollTab />)}
      {activeTab === 'users'        && isAdmin && <UsersTab />}
      {activeTab === 'departments'  && isAdmin && <DepartmentsTab />}
      {activeTab === 'subscription' && isAdmin && <SubscriptionTab />}
      {activeTab === 'ghl'          && isAdmin && (
        <PlanGate feature="crm" description="Sync contacts and events between DIGITRACKER and your DIGI5Y CRM."><GHLIntegrationTab /></PlanGate>
      )}
      {activeTab === 'archive'      && isAdmin && <ArchiveTab />}
    </div>
  )
}
