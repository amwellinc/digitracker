import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import type { User, UserRole, UserCountry, Department } from '@/types'
import { COUNTRY_OPTIONS, ROLE_OPTIONS, ROLE_COLORS } from '@/lib/constants'
import { invalidateReportsAccessCache } from '@/hooks/useReportsAccess'
import { buildArchiveText, archiveStoragePath, type ArchiveSnapshot } from '@/lib/archiveExport'

const ROLES: UserRole[] = ROLE_OPTIONS

interface UserForm {
  name: string
  email: string
  role: UserRole
  manager_id: string
  annual_leave: string
  time_off: string
  reporting_time_in: string
  reporting_time_out: string
  country: UserCountry
  phone: string
  appointed_as: string
  department_id: string
  address_line1: string
  address_line2: string
  address_city: string
  address_pin_code: string
  emergency_contact_name: string
  emergency_contact_phone: string
}

const emptyForm = (): UserForm => ({
  name: '', email: '', role: 'Staff', manager_id: '',
  annual_leave: '14', time_off: '40',
  reporting_time_in: '10:00', reporting_time_out: '19:00',
  country: 'SG', phone: '', appointed_as: '', department_id: '',
  address_line1: '', address_line2: '', address_city: '', address_pin_code: '',
  emergency_contact_name: '', emergency_contact_phone: '',
})

function avatarBg(role: UserRole) {
  switch (role) {
    case 'Admin':   return 'bg-violet-100 text-violet-700'
    case 'Manager': return 'bg-blue-100 text-blue-700'
    default:        return 'bg-gray-100 text-gray-600'
  }
}

function initials(name: string) {
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

// supabase-js doesn't parse a Functions error response body into `error.message` —
// the real message lives on `error.context` (the raw Response). Fall back gracefully.
async function extractFunctionError(error: unknown, data: unknown): Promise<string | undefined> {
  if (!error) return (data as { error?: string } | null)?.error
  const ctx = (error as { context?: Response }).context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json() as { error?: string }
      if (body?.error) return body.error
    } catch {
      // fall through to generic message below
    }
  }
  return (error as { message?: string }).message ?? 'Failed to set password.'
}

export function UsersTab() {
  const { user: currentUser } = useAuth()
  const [users, setUsers]     = useState<User[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch]   = useState('')
  const [showArchived, setShowArchived] = useState(false)

  const [showAddModal, setShowAddModal]   = useState(false)
  const [viewUser, setViewUser]           = useState<User | null>(null)
  const [editUser, setEditUser]           = useState<User | null>(null)
  const [deleteUser, setDeleteUser]       = useState<User | null>(null)

  const [form, setForm]     = useState<UserForm>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [msg, setMsg]       = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [inviting, setInviting] = useState<string | null>(null)  // userId being invited
  const [inviteAllBusy, setInviteAllBusy] = useState(false)
  const [passwordUser, setPasswordUser] = useState<User | null>(null)
  const [managersCanViewReports, setManagersCanViewReports] = useState(false)
  const [savingReportsAccess, setSavingReportsAccess] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [settingPassword, setSettingPassword] = useState(false)
  const [pwMsg, setPwMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [suspendingId, setSuspendingId] = useState<string | null>(null)
  const [archiving, setArchiving] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [maxSeats, setMaxSeats] = useState<number | null>(null)

  const fetchUsers = useCallback(async () => {
    if (!currentUser) return
    setLoading(true)
    const { data } = await supabase
      .from('users')
      .select('*')
      .eq('sub_account', currentUser.sub_account)
      .order('created_at', { ascending: true })
    setUsers((data as User[]) ?? [])
    setLoading(false)
  }, [currentUser])

  useEffect(() => { void fetchUsers() }, [fetchUsers])

  useEffect(() => {
    if (!currentUser) return
    void supabase
      .from('departments')
      .select('*')
      .eq('sub_account', currentUser.sub_account)
      .order('name', { ascending: true })
      .then(({ data }) => setDepartments((data as Department[]) ?? []))
  }, [currentUser])

  useEffect(() => {
    if (!currentUser) return
    void supabase
      .from('sub_accounts')
      .select('managers_can_view_reports')
      .eq('code', currentUser.sub_account)
      .single()
      .then(({ data }) => {
        setManagersCanViewReports(Boolean((data as { managers_can_view_reports?: boolean } | null)?.managers_can_view_reports))
      })
  }, [currentUser])

  useEffect(() => {
    if (!currentUser) return
    void supabase
      .rpc('sub_account_max_seats', { p_sub_account: currentUser.sub_account })
      .then(({ data }) => setMaxSeats(typeof data === 'number' ? data : null))
  }, [currentUser])

  const isMaxedOut = maxSeats !== null && users.length >= maxSeats

  async function toggleReportsAccess() {
    if (!currentUser) return
    const next = !managersCanViewReports
    setSavingReportsAccess(true)
    const { error } = await supabase
      .from('sub_accounts')
      .update({ managers_can_view_reports: next })
      .eq('code', currentUser.sub_account)
    setSavingReportsAccess(false)
    if (!error) {
      setManagersCanViewReports(next)
      invalidateReportsAccessCache(currentUser.sub_account)
    }
  }

  function openAdd() {
    if (isMaxedOut) {
      alert('You have maxed out — upgrade your plan to add more users.')
      return
    }
    setForm(emptyForm()); setMsg(null); setShowAddModal(true)
  }

  function openEdit(u: User) {
    setForm({
      name: u.name,
      email: u.email,
      role: u.role,
      manager_id: u.manager_id ?? '',
      annual_leave: String(u.annual_leave),
      time_off: String(u.time_off),
      reporting_time_in: u.reporting_time_in,
      reporting_time_out: u.reporting_time_out,
      country: u.country ?? 'SG',
      phone: u.phone ?? '',
      appointed_as: u.appointed_as ?? '',
      department_id: u.department_id ?? '',
      address_line1: u.address_line1 ?? '',
      address_line2: u.address_line2 ?? '',
      address_city: u.address_city ?? '',
      address_pin_code: u.address_pin_code ?? '',
      emergency_contact_name: u.emergency_contact_name ?? '',
      emergency_contact_phone: u.emergency_contact_phone ?? '',
    })
    setMsg(null)
    setViewUser(null)
    setEditUser(u)
  }

  function patch(key: keyof UserForm, val: string) {
    setForm(f => ({ ...f, [key]: val }))
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!currentUser) return
    setSaving(true); setMsg(null)
    const email = form.email.toLowerCase().trim()
    const { error } = await supabase.from('users').insert({
      name: form.name.trim(),
      email,
      role: form.role,
      sub_account: currentUser.sub_account,
      manager_id: form.manager_id || null,
      annual_leave: Number(form.annual_leave),
      time_off: Number(form.time_off),
      reporting_time_in: form.reporting_time_in,
      reporting_time_out: form.reporting_time_out,
      country: form.country,
      phone: form.phone.trim() || null,
      appointed_as: form.appointed_as.trim() || null,
      department_id: form.department_id || null,
      address_line1: form.address_line1.trim() || null,
      address_line2: form.address_line2.trim() || null,
      address_city: form.address_city.trim() || null,
      address_pin_code: form.address_pin_code.trim() || null,
      emergency_contact_name: form.emergency_contact_name.trim() || null,
      emergency_contact_phone: form.emergency_contact_phone.trim() || null,
    })
    if (error) {
      setSaving(false)
      setMsg({
        type: 'error',
        text: error.message.includes('row-level security')
          ? 'You have maxed out — upgrade your plan to add more users.'
          : error.message,
      })
      return
    }

    // Creating the user record does not give them a way to sign in on its own —
    // send the invite immediately so "Add User" actually grants access. This
    // is an existing company adding a staff member, not a new signup, so it
    // must land on a password-setup form, never the plan/pricing page.
    const { data: inviteData, error: inviteFnError } = await supabase.functions.invoke('invite-staff-user', { body: { email } })
    const inviteError = await extractFunctionError(inviteFnError, inviteData)
    setSaving(false)
    setMsg(inviteError
      ? { type: 'error', text: `${form.name} added, but the invite email failed to send: ${inviteError}. Use the Invite button on their row to retry.` }
      : { type: 'success', text: `${form.name} added and invited — check ${email} to set up their password.` }
    )
    void fetchUsers()
    setTimeout(() => { setShowAddModal(false); setMsg(null) }, 2000)
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editUser) return
    setSaving(true); setMsg(null)

    const newEmail = form.email.trim().toLowerCase()
    // Compare with the same trim+lowercase normalization on both sides —
    // editUser.email can carry stray whitespace from older rows (handleAdd's
    // own .trim() only applies going forward), and comparing it untrimmed
    // against a trimmed newEmail made Save falsely detect an email change
    // whenever the admin edited any OTHER field and never touched email at
    // all, sending every such save through admin-change-email instead of a
    // plain profile update.
    const emailChanged = newEmail !== editUser.email.trim().toLowerCase()

    // Changing the sign-in email touches Supabase Auth, which needs the
    // service-role key — that has to go through admin-change-email, not a
    // plain client update(). Do this before the rest of the profile fields
    // so an email-change error is reported before anything else is saved.
    if (emailChanged) {
      const { data, error } = await supabase.functions.invoke('admin-change-email', {
        body: { targetUserId: editUser.id, newEmail },
      })
      const fnError = await extractFunctionError(error, data)
      if (fnError) {
        setSaving(false)
        setMsg({ type: 'error', text: `Could not change email: ${fnError}` })
        return
      }
    }

    const { error } = await supabase.from('users').update({
      name: form.name.trim(),
      role: form.role,
      manager_id: form.manager_id || null,
      annual_leave: Number(form.annual_leave),
      time_off: Number(form.time_off),
      reporting_time_in: form.reporting_time_in,
      reporting_time_out: form.reporting_time_out,
      country: form.country,
      phone: form.phone.trim() || null,
      appointed_as: form.appointed_as.trim() || null,
      department_id: form.department_id || null,
      address_line1: form.address_line1.trim() || null,
      address_line2: form.address_line2.trim() || null,
      address_city: form.address_city.trim() || null,
      address_pin_code: form.address_pin_code.trim() || null,
      emergency_contact_name: form.emergency_contact_name.trim() || null,
      emergency_contact_phone: form.emergency_contact_phone.trim() || null,
    }).eq('id', editUser.id)

    if (emailChanged) {
      // The email itself already changed regardless of how the update above
      // goes, so send the invite to the new address either way.
      await supabase.functions.invoke('invite-staff-user', { body: { email: newEmail } })
    }

    setSaving(false)
    if (error) { setMsg({ type: 'error', text: error.message }); return }
    void fetchUsers()

    if (emailChanged) {
      setMsg({ type: 'success', text: `Email changed to ${newEmail} — a link to set up their password was sent there.` })
      setTimeout(() => { setEditUser(null); setMsg(null) }, 2500)
    } else {
      setEditUser(null)
    }
  }

  async function toggleSuspend(u: User) {
    setSuspendingId(u.id)
    const suspended = u.status !== 'suspended'
    const { data, error } = await supabase.functions.invoke('admin-set-suspension', {
      body: { targetUserId: u.id, suspended },
    })
    setSuspendingId(null)
    const fnError = await extractFunctionError(error, data)
    if (fnError) { setMsg({ type: 'error', text: fnError }); return }
    const nextStatus = suspended ? 'suspended' : 'active'
    void fetchUsers()
    if (viewUser?.id === u.id) setViewUser({ ...viewUser, status: nextStatus })
  }

  function confirmToggleArchive(u: User) {
    const question = u.status === 'suspended'
      ? `Restore ${u.name}? They will be able to log in again immediately.`
      : `Archive ${u.name}? They will lose all access immediately. Their tasks, time logs and history are kept and stay visible to you. You can restore them at any time.`
    if (window.confirm(question)) void toggleSuspend(u)
  }

  // Files live in Supabase Storage, not the database — a DB cascade delete
  // never touches them, so they'd otherwise be orphaned forever. Every file
  // for this user lives under `<user_id>/…` in these buckets by convention.
  async function purgeUserStorageFiles(userId: string) {
    for (const bucket of ['documents', 'screenshots'] as const) {
      const { data: files, error: listError } = await supabase.storage.from(bucket).list(userId, { limit: 1000 })
      if (listError || !files || files.length === 0) continue
      const paths = files.map(f => `${userId}/${f.name}`)
      await supabase.storage.from(bucket).remove(paths)
    }
  }

  // Deleting purges the account permanently, so it's only allowed once the
  // account is suspended, and everything about it is snapshotted into a
  // downloadable archive file before the row (and everything cascading from
  // it) is removed.
  async function handleDelete() {
    if (!deleteUser || !currentUser || deleteUser.id === currentUser.id) return
    setDeleting(true)
    setDeleteError(null)

    // The server only lets an archived (suspended) account be deleted, so an
    // active user is archived first as part of the same confirmed action.
    if (deleteUser.status !== 'suspended') {
      const { data: suspendData, error: suspendFnError } = await supabase.functions.invoke('admin-set-suspension', {
        body: { targetUserId: deleteUser.id, suspended: true },
      })
      const suspendError = await extractFunctionError(suspendFnError, suspendData)
      if (suspendError) {
        setDeleting(false)
        setDeleteError(`Could not archive user before deleting: ${suspendError}`)
        return
      }
      void fetchUsers()
    }

    const { data: snapshot, error: snapshotError } = await supabase
      .rpc('build_user_archive_snapshot', { p_user_id: deleteUser.id })
    if (snapshotError || !snapshot) {
      setDeleting(false)
      setDeleteError(snapshotError?.message ?? 'Failed to build archive snapshot.')
      return
    }

    setArchiving(true)
    const archiveText = buildArchiveText(
      snapshot as ArchiveSnapshot,
      currentUser.name,
      currentUser.email,
    )
    const path = archiveStoragePath(deleteUser.sub_account, deleteUser.name)
    const { error: uploadError } = await supabase.storage
      .from('documents')
      .upload(path, new Blob([archiveText], { type: 'text/plain' }))
    if (uploadError) {
      setArchiving(false)
      setDeleting(false)
      setDeleteError(`Failed to save archive file: ${uploadError.message}`)
      return
    }

    await purgeUserStorageFiles(deleteUser.id)
    setArchiving(false)

    // Remove the Auth account too, while the public.users row this call
    // authorizes against still exists -- archive_and_delete_user below can
    // only ever reach public.users, and leaving the Auth account behind
    // would permanently block this email from ever being reused (see
    // admin-delete-user-auth's header comment).
    const { data: authDeleteData, error: authDeleteFnError } = await supabase.functions.invoke('admin-delete-user-auth', {
      body: { targetUserId: deleteUser.id },
    })
    const authDeleteError = await extractFunctionError(authDeleteFnError, authDeleteData)
    if (authDeleteError) {
      setDeleting(false)
      setDeleteError(authDeleteError)
      return
    }

    const { error: purgeError } = await supabase.rpc('archive_and_delete_user', {
      p_user_id: deleteUser.id,
      p_archive_url: path,
      p_archive_size: archiveText.length,
      p_archive_title: `${deleteUser.name} — Archived ${new Date().toLocaleDateString()}`,
    })
    setArchiving(false)
    setDeleting(false)
    if (purgeError) { setDeleteError(purgeError.message); return }

    void fetchUsers()
    setDeleteUser(null)
  }

  async function sendInvite(u: User) {
    setInviting(u.id)
    const { data, error: fnError } = await supabase.functions.invoke('invite-staff-user', { body: { email: u.email } })
    const error = await extractFunctionError(fnError, data)
    setInviting(null)
    if (error) {
      setMsg({ type: 'error', text: `Could not invite ${u.name}: ${error}` })
    } else {
      setMsg({ type: 'success', text: `Invite sent to ${u.email}` })
    }
    setTimeout(() => setMsg(null), 3000)
  }

  async function inviteAll() {
    setInviteAllBusy(true)
    let sent = 0; let failed = 0
    for (const u of users) {
      const { data, error: fnError } = await supabase.functions.invoke('invite-staff-user', { body: { email: u.email } })
      const error = await extractFunctionError(fnError, data)
      if (error) failed++ ; else sent++
      // small delay to avoid hammering SMTP
      await new Promise(r => setTimeout(r, 500))
    }
    setInviteAllBusy(false)
    setMsg({
      type: failed === 0 ? 'success' : 'error',
      text: `Sent ${sent} invite${sent !== 1 ? 's' : ''}${failed > 0 ? `, ${failed} failed` : ''}.`,
    })
    setTimeout(() => setMsg(null), 5000)
  }

  function openSetPassword(u: User) {
    setPasswordUser(u)
    setNewPassword('')
    setConfirmPassword('')
    setPwMsg(null)
  }

  async function handleSetPassword(e: React.FormEvent) {
    e.preventDefault()
    if (!passwordUser) return
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: 'error', text: 'Passwords do not match.' })
      return
    }
    if (newPassword.length < 8) {
      setPwMsg({ type: 'error', text: 'Password must be at least 8 characters.' })
      return
    }
    setSettingPassword(true); setPwMsg(null)
    const { data, error } = await supabase.functions.invoke('admin-set-password', {
      body: { targetUserId: passwordUser.id, password: newPassword },
    })
    setSettingPassword(false)
    const fnError = await extractFunctionError(error, data)
    if (fnError) {
      setPwMsg({ type: 'error', text: fnError })
      return
    }
    setPwMsg({ type: 'success', text: `Password set for ${passwordUser.name}. They can now sign in with email + password — no magic link needed.` })
    setNewPassword(''); setConfirmPassword('')
    setTimeout(() => { setPasswordUser(null); setPwMsg(null) }, 3000)
  }

  const managers = users.filter(u => (u.role === 'Manager' || u.role === 'Admin') && u.status === 'active')
  const archivedCount = users.filter(u => u.status === 'suspended').length
  const filtered = users.filter(u =>
    (showArchived || u.status !== 'suspended') && (
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
    )
  )

  return (
    <div>
      {/* Toast */}
      {msg && (
        <div className={`mb-4 px-4 py-3 rounded-lg text-sm font-medium ${
          msg.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'
        }`}>
          {msg.text}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Users & Roles</h2>
          <p className="text-sm text-gray-500">
            {users.length} user{users.length !== 1 ? 's' : ''} in this workspace
            {maxSeats !== null && (
              <span className={isMaxedOut ? 'text-amber-600 font-medium' : 'text-gray-400'}>
                {' '}· {users.length} of {maxSeats} seats used
                {isMaxedOut && ' — upgrade your plan for more'}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={inviteAll}
            disabled={inviteAllBusy || users.length === 0}
            className="flex items-center gap-2 bg-teal-600 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-teal-700 disabled:opacity-50 transition-colors"
          >
            {inviteAllBusy ? '⏳ Sending…' : '📧 Invite All'}
          </button>
          <button
            onClick={openAdd}
            title={isMaxedOut ? 'You have maxed out — upgrade your plan to add more users.' : undefined}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              isMaxedOut
                ? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                : 'bg-violet-600 text-white hover:bg-violet-700'
            }`}
          >
            <span className="text-lg leading-none">+</span> {isMaxedOut ? 'Maxed Out — Upgrade' : 'Add User'}
          </button>
        </div>
      </div>

      {/* Reports access toggle */}
      <div className="flex items-center justify-between p-3 mb-4 bg-gray-50 rounded-lg border border-gray-200">
        <div>
          <p className="text-sm font-medium text-gray-800">Allow Managers to view Reports</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Admins always have access to Reports. Turn this on to let Managers see it too.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void toggleReportsAccess()}
          disabled={savingReportsAccess}
          className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors disabled:opacity-50 ${
            managersCanViewReports ? 'bg-violet-600' : 'bg-gray-300'
          }`}
        >
          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow mt-0.5 transition-transform ${
            managersCanViewReports ? 'translate-x-5' : 'translate-x-0.5'
          }`} />
        </button>
      </div>

      {/* Search */}
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <input
          placeholder="Search by name or email…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full max-w-xs border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
        <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={e => setShowArchived(e.target.checked)}
            className="rounded border-gray-300 text-violet-600 focus:ring-violet-500"
          />
          Show archived ({archivedCount})
        </label>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        {loading ? (
          <div className="flex items-center justify-center h-40 text-sm text-gray-400">Loading users…</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600 whitespace-nowrap">User</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 whitespace-nowrap">Email</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 whitespace-nowrap">Role</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 whitespace-nowrap">Status</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 whitespace-nowrap">Manager</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 whitespace-nowrap">Country</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600 whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-gray-400">
                    {search ? 'No users match your search.' : archivedCount > 0 && !showArchived ? 'No active users. Tick "Show archived" to see archived users.' : 'No users yet. Add your first user.'}
                  </td>
                </tr>
              )}
              {filtered.map(u => {
                const manager = users.find(m => m.id === u.manager_id)
                const isSelf  = u.id === currentUser?.id
                const country = COUNTRY_OPTIONS.find(c => c.code === u.country)
                return (
                  <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                    {/* Avatar + Name — click directly opens Edit */}
                    <td
                      className="px-4 py-3 cursor-pointer"
                      onClick={() => openEdit(u)}
                    >
                      <div className="flex items-center gap-3">
                        {u.profile_image ? (
                          <img
                            src={u.profile_image}
                            alt={u.name}
                            className="w-10 h-10 rounded-full object-cover ring-2 ring-white shadow-sm flex-shrink-0"
                          />
                        ) : (
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ring-2 ring-white shadow-sm ${avatarBg(u.role)}`}>
                            {initials(u.name)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-violet-700 hover:underline truncate">
                            {u.name}
                            {isSelf && <span className="ml-1.5 text-xs font-normal text-gray-400">(you)</span>}
                          </p>
                          <p className="text-xs text-gray-400 mt-0.5">{u.reporting_time_in} – {u.reporting_time_out}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600 text-sm">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full ${ROLE_COLORS[u.role]}`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                        u.status === 'suspended' ? 'bg-gray-200 text-gray-600' : 'bg-emerald-50 text-emerald-700'
                      }`}>
                        {u.status === 'suspended' ? 'Archived' : 'Active'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600 text-sm whitespace-nowrap">{manager?.name ?? <span className="text-gray-300">—</span>}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 text-sm text-gray-700">
                        <span>{country?.flag ?? '🌐'}</span>
                        <span className="text-xs text-gray-500">{country?.label ?? u.country ?? '—'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => void sendInvite(u)}
                          disabled={inviting === u.id}
                          className="text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md px-3 py-1.5 transition-colors disabled:opacity-50"
                        >
                          {inviting === u.id ? '⏳' : '📧 Invite'}
                        </button>
                        <button
                          onClick={() => openSetPassword(u)}
                          className="text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md px-3 py-1.5 transition-colors"
                        >
                          🔑 Set Password
                        </button>
                        <button
                          onClick={() => setViewUser(u)}
                          className="text-xs font-medium text-gray-500 hover:text-gray-700 border border-gray-200 hover:border-gray-300 rounded-md px-3 py-1.5 transition-colors"
                        >
                          View
                        </button>
                        <button
                          onClick={() => openEdit(u)}
                          className="text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-md px-3 py-1.5 transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => !isSelf && confirmToggleArchive(u)}
                          disabled={isSelf || suspendingId === u.id}
                          className={`text-xs font-semibold rounded-md px-3 py-1.5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                            u.status === 'suspended'
                              ? 'text-white bg-emerald-600 hover:bg-emerald-700'
                              : 'text-amber-700 bg-amber-100 hover:bg-amber-200'
                          }`}
                        >
                          {suspendingId === u.id ? '⏳' : u.status === 'suspended' ? 'Restore' : 'Archive'}
                        </button>
                        <button
                          onClick={() => !isSelf && setDeleteUser(u)}
                          disabled={isSelf}
                          title={isSelf ? 'You cannot delete your own account' : undefined}
                          className="text-xs font-semibold text-white bg-red-500 hover:bg-red-600 rounded-md px-3 py-1.5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Profile View Modal ──────────────────────────────────────────── */}
      {viewUser && !editUser && !deleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setViewUser(null)}>
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-4">
            {/* Profile header */}
            <div className="relative bg-gradient-to-br from-violet-600 to-violet-800 px-6 pt-8 pb-16">
              <button
                onClick={() => setViewUser(null)}
                className="absolute top-4 right-4 text-white/70 hover:text-white text-xl leading-none"
              >
                &times;
              </button>
              <div className="flex flex-col items-center text-center">
                {viewUser.profile_image ? (
                  <img
                    src={viewUser.profile_image}
                    alt={viewUser.name}
                    className="w-20 h-20 rounded-full object-cover ring-4 ring-white/30 shadow-lg mb-3"
                  />
                ) : (
                  <div className={`w-20 h-20 rounded-full flex items-center justify-center text-2xl font-bold ring-4 ring-white/30 shadow-lg mb-3 ${avatarBg(viewUser.role)}`}>
                    {initials(viewUser.name)}
                  </div>
                )}
                <h2 className="text-xl font-bold text-white">{viewUser.name}</h2>
                <p className="text-violet-200 text-sm mt-0.5">{viewUser.email}</p>
                <span className={`mt-2 inline-block text-xs font-semibold px-3 py-1 rounded-full ${ROLE_COLORS[viewUser.role]}`}>
                  {viewUser.role}
                </span>
              </div>
            </div>

            {/* Profile details */}
            <div className="-mt-8 mx-4 bg-white rounded-xl shadow border border-gray-100 divide-y divide-gray-50">
              <ProfileRow icon="🪪" label="Appointed As">
                {viewUser.appointed_as || <span className="text-gray-400">Not set</span>}
              </ProfileRow>
              <ProfileRow icon="🏬" label="Department / Team">
                {departments.find(d => d.id === viewUser.department_id)?.name ?? <span className="text-gray-400">Not assigned</span>}
              </ProfileRow>
              <ProfileRow icon="👔" label="Manager">
                {users.find(m => m.id === viewUser.manager_id)?.name ?? <span className="text-gray-400">No manager assigned</span>}
              </ProfileRow>
              <ProfileRow icon="🌏" label="Country">
                {(() => {
                  const c = COUNTRY_OPTIONS.find(x => x.code === viewUser.country)
                  return c ? `${c.flag} ${c.label}` : viewUser.country ?? '—'
                })()}
              </ProfileRow>
              <ProfileRow icon="📞" label="Phone">
                {viewUser.phone
                  ? `${COUNTRY_OPTIONS.find(c => c.code === viewUser.country)?.dialCode ?? ''} ${viewUser.phone}`.trim()
                  : <span className="text-gray-400">Not provided</span>}
              </ProfileRow>
              <ProfileRow icon="📍" label="Physical Address">
                {viewUser.address_line1
                  ? [viewUser.address_line1, viewUser.address_line2, viewUser.address_city, viewUser.address_pin_code].filter(Boolean).join(', ')
                  : <span className="text-gray-400">Not provided</span>}
              </ProfileRow>
              <ProfileRow icon="🌐" label="Remote Address (IP)">
                {viewUser.last_ip_address
                  ? <span className="font-mono">{viewUser.last_ip_address}</span>
                  : <span className="text-gray-400">Not captured yet</span>}
              </ProfileRow>
              <ProfileRow icon="🆘" label="Emergency Contact">
                {viewUser.emergency_contact_name
                  ? `${viewUser.emergency_contact_name}${viewUser.emergency_contact_phone ? ` — ${viewUser.emergency_contact_phone}` : ''}`
                  : <span className="text-gray-400">Not provided</span>}
              </ProfileRow>
              <ProfileRow icon="⏰" label="Work Hours">
                {viewUser.reporting_time_in} – {viewUser.reporting_time_out}
              </ProfileRow>
              <ProfileRow icon="🌴" label="Annual Leave">
                {viewUser.annual_leave} days
              </ProfileRow>
              <ProfileRow icon="🕐" label="Time-Off Balance">
                {viewUser.time_off} hours
              </ProfileRow>
              <ProfileRow icon="📅" label="Member Since">
                {new Date(viewUser.created_at).toLocaleDateString('en-SG', { year: 'numeric', month: 'long', day: 'numeric' })}
              </ProfileRow>
            </div>
            </div>

            {/* Actions — pinned below the scrollable profile */}
            <div className="flex items-center justify-between gap-2 px-4 py-4 border-t border-gray-100 flex-shrink-0">
              <div className="flex gap-2">
                <button
                  onClick={() => { setDeleteUser(viewUser); setViewUser(null) }}
                  disabled={viewUser.id === currentUser?.id}
                  className="text-sm font-semibold text-white bg-red-500 hover:bg-red-600 rounded-lg px-3 py-2 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  Delete
                </button>
                <button
                  onClick={() => confirmToggleArchive(viewUser)}
                  disabled={viewUser.id === currentUser?.id || suspendingId === viewUser.id}
                  className={`text-sm font-semibold rounded-lg px-3 py-2 disabled:opacity-30 disabled:cursor-not-allowed transition-colors ${
                    viewUser.status === 'suspended'
                      ? 'text-white bg-emerald-600 hover:bg-emerald-700'
                      : 'text-amber-700 bg-amber-100 hover:bg-amber-200'
                  }`}
                >
                  {suspendingId === viewUser.id ? '⏳' : viewUser.status === 'suspended' ? 'Restore' : 'Archive'}
                </button>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setViewUser(null)} className="btn-ghost text-sm">
                  Close
                </button>
                <button
                  onClick={() => openEdit(viewUser)}
                  className="btn-primary text-sm"
                >
                  Edit Profile
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Add Modal ──────────────────────────────────────────────────── */}
      {showAddModal && (
        <Modal title="Add User" onClose={() => setShowAddModal(false)}>
          <form onSubmit={handleAdd} className="space-y-4">
            <FormRow label="Full Name">
              <input required value={form.name} onChange={e => patch('name', e.target.value)}
                placeholder="Jane Smith" className="input" />
            </FormRow>
            <FormRow label="Email">
              <input required type="email" value={form.email} onChange={e => patch('email', e.target.value)}
                placeholder="jane@company.com" className="input" />
            </FormRow>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Role">
                <RoleSelect value={form.role} onChange={v => patch('role', v)} />
              </FormRow>
              <FormRow label="Manager">
                <ManagerSelect value={form.manager_id} managers={managers} onChange={v => patch('manager_id', v)} />
              </FormRow>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Appointed As">
                <input value={form.appointed_as} onChange={e => patch('appointed_as', e.target.value)}
                  placeholder="e.g. Customer Support Lead" className="input" />
              </FormRow>
              <FormRow label="Department / Team">
                <DepartmentSelect value={form.department_id} departments={departments} onChange={v => patch('department_id', v)} />
              </FormRow>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Country">
                <CountrySelect value={form.country as UserCountry} onChange={v => patch('country', v)} />
              </FormRow>
              <FormRow label="Phone">
                <PhoneInput country={form.country as UserCountry} value={form.phone} onChange={v => patch('phone', v)} />
              </FormRow>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Annual Leave (days)">
                <input type="number" min={0} value={form.annual_leave}
                  onChange={e => patch('annual_leave', e.target.value)} className="input" />
              </FormRow>
              <FormRow label="Time-off (hours)">
                <input type="number" min={0} value={form.time_off}
                  onChange={e => patch('time_off', e.target.value)} className="input" />
              </FormRow>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Clock-in">
                <input type="time" value={form.reporting_time_in}
                  onChange={e => patch('reporting_time_in', e.target.value)} className="input" />
              </FormRow>
              <FormRow label="Clock-out">
                <input type="time" value={form.reporting_time_out}
                  onChange={e => patch('reporting_time_out', e.target.value)} className="input" />
              </FormRow>
            </div>
            <LocationAndEmergencyFields form={form} patch={patch} />
            {msg && <p className={`text-sm ${msg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>{msg.text}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="btn-ghost">Cancel</button>
              <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Adding…' : 'Add User'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Edit Modal ─────────────────────────────────────────────────── */}
      {editUser && (
        <Modal title={`Edit — ${editUser.name}`} onClose={() => setEditUser(null)}>
          <form onSubmit={handleEdit} className="space-y-4">
            <FormRow label="Full Name">
              <input required value={form.name} onChange={e => patch('name', e.target.value)} className="input" />
            </FormRow>
            <FormRow label="Email">
              <input
                required type="email"
                value={form.email} onChange={e => patch('email', e.target.value)}
                className="input"
              />
              <p className="text-xs text-gray-400 mt-1">
                Changing this signs {editUser.name} out of their current session and emails them a new sign-in link.
              </p>
            </FormRow>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Role">
                <RoleSelect value={form.role} onChange={v => patch('role', v)} />
              </FormRow>
              <FormRow label="Manager">
                <ManagerSelect value={form.manager_id}
                  managers={managers.filter(m => m.id !== editUser.id)}
                  onChange={v => patch('manager_id', v)} />
              </FormRow>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Appointed As">
                <input value={form.appointed_as} onChange={e => patch('appointed_as', e.target.value)}
                  placeholder="e.g. Customer Support Lead" className="input" />
              </FormRow>
              <FormRow label="Department / Team">
                <DepartmentSelect value={form.department_id} departments={departments} onChange={v => patch('department_id', v)} />
              </FormRow>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Country">
                <CountrySelect value={form.country as UserCountry} onChange={v => patch('country', v)} />
              </FormRow>
              <FormRow label="Phone">
                <PhoneInput country={form.country as UserCountry} value={form.phone} onChange={v => patch('phone', v)} />
              </FormRow>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Annual Leave (days)">
                <input type="number" min={0} value={form.annual_leave}
                  onChange={e => patch('annual_leave', e.target.value)} className="input" />
              </FormRow>
              <FormRow label="Time-off (hours)">
                <input type="number" min={0} value={form.time_off}
                  onChange={e => patch('time_off', e.target.value)} className="input" />
              </FormRow>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <FormRow label="Clock-in">
                <input type="time" value={form.reporting_time_in}
                  onChange={e => patch('reporting_time_in', e.target.value)} className="input" />
              </FormRow>
              <FormRow label="Clock-out">
                <input type="time" value={form.reporting_time_out}
                  onChange={e => patch('reporting_time_out', e.target.value)} className="input" />
              </FormRow>
            </div>
            <LocationAndEmergencyFields form={form} patch={patch} />
            {msg && <p className={`text-sm ${msg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>{msg.text}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setEditUser(null)} className="btn-ghost">Cancel</button>
              <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving…' : 'Save Changes'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Set Password ───────────────────────────────────────────────── */}
      {passwordUser && (
        <Modal title="Set Password" onClose={() => setPasswordUser(null)}>
          <div className="flex items-center gap-4 mb-4">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center text-lg font-bold flex-shrink-0 ${avatarBg(passwordUser.role)}`}>
              {initials(passwordUser.name)}
            </div>
            <div>
              <p className="font-semibold text-gray-900">{passwordUser.name}</p>
              <p className="text-sm text-gray-500">{passwordUser.email}</p>
            </div>
          </div>
          <p className="text-xs text-gray-500 mb-4">
            Sets a password this user can sign in with immediately — no magic-link email required.
            Share it with them directly (phone, in person, etc.).
          </p>
          <form onSubmit={handleSetPassword} className="space-y-4">
            <FormRow label="New password">
              <input
                required type="text" autoComplete="new-password"
                value={newPassword} onChange={e => setNewPassword(e.target.value)}
                placeholder="At least 8 characters" className="input font-mono"
              />
            </FormRow>
            <FormRow label="Confirm password">
              <input
                required type="text" autoComplete="new-password"
                value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Repeat the password" className="input font-mono"
              />
            </FormRow>
            {pwMsg && <p className={`text-sm ${pwMsg.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>{pwMsg.text}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setPasswordUser(null)} className="btn-ghost">Cancel</button>
              <button type="submit" disabled={settingPassword} className="btn-primary">
                {settingPassword ? 'Setting…' : 'Set Password'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Delete Confirm ─────────────────────────────────────────────── */}
      {deleteUser && (
        <Modal title="Delete User" onClose={() => { setDeleteUser(null); setDeleteError(null) }}>
          <div className="flex items-center gap-4 mb-4">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center text-lg font-bold flex-shrink-0 ${avatarBg(deleteUser.role)}`}>
              {initials(deleteUser.name)}
            </div>
            <div>
              <p className="font-semibold text-gray-900">{deleteUser.name}</p>
              <p className="text-sm text-gray-500">{deleteUser.email}</p>
            </div>
          </div>
          <p className="text-sm text-gray-600 mb-1">
            Are you sure you want to permanently delete <strong>{deleteUser.name}</strong>?
          </p>
          {deleteUser.status !== 'suspended' && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-2">
              This user is still active. They will be archived (locked out) first, then deleted.
              If you only want to remove their access, use <strong>Archive</strong> instead — it keeps everything and can be restored.
            </p>
          )}
          <p className="text-xs text-gray-400 mb-5">
            A full record (profile, time logs, leave, tasks, KPIs, documents) is saved to the Archive
            first, then everything is permanently purged. This cannot be undone.
          </p>
          {deleteError && <p className="text-sm text-red-600 mb-4">{deleteError}</p>}
          <div className="flex justify-end gap-3">
            <button onClick={() => { setDeleteUser(null); setDeleteError(null) }} className="btn-ghost">Cancel</button>
            <button
              onClick={() => void handleDelete()}
              disabled={deleting}
              className="bg-red-600 text-white text-sm font-medium rounded-lg px-4 py-2 hover:bg-red-700 disabled:opacity-50"
            >
              {archiving ? 'Archiving…' : deleting ? 'Deleting…' : 'Archive & Delete'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ProfileRow({ icon, label, children }: { icon: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-5 py-3">
      <span className="text-base w-6 text-center flex-shrink-0">{icon}</span>
      <span className="text-xs font-medium text-gray-400 w-28 flex-shrink-0">{label}</span>
      <span className="text-sm font-medium text-gray-800">{children}</span>
    </div>
  )
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3 className="font-semibold text-gray-900">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">&times;</button>
        </div>
        <div className="px-6 py-4">{children}</div>
      </div>
    </div>
  )
}

function FormRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
    </div>
  )
}

function RoleSelect({ value, onChange }: { value: UserRole; onChange: (v: UserRole) => void }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value as UserRole)} className="input">
      {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
    </select>
  )
}

function ManagerSelect({ value, managers, onChange }: { value: string; managers: User[]; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className="input">
      <option value="">— No manager —</option>
      {managers.map(m => <option key={m.id} value={m.id}>{m.name} ({m.role})</option>)}
    </select>
  )
}

function DepartmentSelect({ value, departments, onChange }: { value: string; departments: Department[]; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className="input">
      <option value="">— No department —</option>
      {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
    </select>
  )
}

function CountrySelect({ value, onChange }: { value: UserCountry; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className="input">
      {COUNTRY_OPTIONS.map(c => (
        <option key={c.code} value={c.code}>{c.flag} {c.label}</option>
      ))}
    </select>
  )
}

// Address and emergency contact are normally self-edited by each user from
// My Profile (migration 034), so Admin's view of these was read-only and
// empty for anyone who hadn't filled in their own profile yet. Admin needs
// to be able to enter this directly too — e.g. during onboarding, before
// the new hire has ever signed in — so both the Add and Edit forms get the
// same fields ProfileTab's Location/Emergency Contact sections use.
function LocationAndEmergencyFields({ form, patch }: { form: UserForm; patch: (key: keyof UserForm, val: string) => void }) {
  return (
    <>
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide pt-2">Physical Address</p>
      <FormRow label="Address Line 1">
        <input value={form.address_line1} onChange={e => patch('address_line1', e.target.value)}
          placeholder="Street address" className="input" />
      </FormRow>
      <FormRow label="Address Line 2">
        <input value={form.address_line2} onChange={e => patch('address_line2', e.target.value)}
          placeholder="Apartment, unit, floor (optional)" className="input" />
      </FormRow>
      <div className="grid grid-cols-2 gap-3">
        <FormRow label="City">
          <input value={form.address_city} onChange={e => patch('address_city', e.target.value)}
            placeholder="City" className="input" />
        </FormRow>
        <FormRow label="Pin Code">
          <input value={form.address_pin_code} onChange={e => patch('address_pin_code', e.target.value)}
            placeholder="Postal / pin code" className="input" />
        </FormRow>
      </div>

      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide pt-2">Emergency Contact</p>
      <div className="grid grid-cols-2 gap-3">
        <FormRow label="Contact Name">
          <input value={form.emergency_contact_name} onChange={e => patch('emergency_contact_name', e.target.value)}
            placeholder="Full name" className="input" />
        </FormRow>
        <FormRow label="Contact Phone">
          <input type="tel" value={form.emergency_contact_phone} onChange={e => patch('emergency_contact_phone', e.target.value)}
            placeholder="91234567" className="input" />
        </FormRow>
      </div>
    </>
  )
}

function PhoneInput({ country, value, onChange }: { country: UserCountry; value: string; onChange: (v: string) => void }) {
  const dialCode = COUNTRY_OPTIONS.find(c => c.code === country)?.dialCode ?? '+65'
  return (
    <div className="flex gap-1">
      <span className="inline-flex items-center px-2.5 border border-gray-300 rounded-lg bg-gray-50 text-gray-500 text-xs select-none whitespace-nowrap">
        {dialCode}
      </span>
      <input
        type="tel"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="91234567"
        className="input flex-1 min-w-0"
      />
    </div>
  )
}
