import { createContext, useCallback, useEffect, useReducer, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import type { User, SubAccount } from '@/types'

interface AuthState {
  user: User | null
  loading: boolean
  accountBlockedMessage: string | null
}

type AuthAction =
  | { type: 'SIGNED_IN'; user: User }
  | { type: 'SIGNED_OUT'; blockedMessage?: string }

// Outcome of loadUser() itself, so callers that need to know what actually
// happened (e.g. the password sign-in flow) don't have to guess from a timer.
type LoadUserResult =
  | { outcome: 'signed_in' }
  | { outcome: 'blocked'; message: string }
  | { outcome: 'not_found' }

function reducer(_state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case 'SIGNED_IN': return { user: action.user, loading: false, accountBlockedMessage: null }
    case 'SIGNED_OUT': return { user: null, loading: false, accountBlockedMessage: action.blockedMessage ?? null }
  }
}

export interface AuthContextValue {
  user: User | null
  loading: boolean
  accountBlockedMessage: string | null
  isSuperAdmin: boolean
  isAssociate: boolean
  visitingAccount: SubAccount | null
  visitSubAccount: (account: SubAccount) => void
  exitVisit: () => void
  // View As — Super Admin impersonates a staff/manager to see their exact view
  viewAsUser: User | null
  startViewAs: (targetUser: User) => void
  exitViewAs: () => void
  // Magic-link (OTP) — kept for Super Admin and first-time access
  signIn: (email: string, subAccount: string) => Promise<{ error: string | null }>
  // Email + password
  signInWithPassword: (email: string, subAccount: string, password: string) => Promise<{ error: string | null }>
  // Password reset email
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  refreshUser: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

// Fire-and-forget: records the caller's Remote Address for their profile's
// Location section. Never blocks or fails the sign-in flow — a dropped
// request here just means the field stays stale until the next session.
async function captureIp(): Promise<void> {
  try {
    await supabase.functions.invoke('capture-ip')
  } catch {
    // best-effort only
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { user: null, loading: true, accountBlockedMessage: null })
  const [visitingAccount, setVisitingAccount] = useState<SubAccount | null>(null)
  const [viewAsUser, setViewAsUser] = useState<User | null>(null)

  const loadUser = useCallback(async (authEmail: string): Promise<LoadUserResult> => {
    // Primary: email lookup — works for all users regardless of how they were created
    const { data: byEmail } = await supabase
      .from('users')
      .select('*')
      .ilike('email', authEmail.trim())
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()

    if (byEmail) {
      dispatch({ type: 'SIGNED_IN', user: byEmail as User })
      void captureIp()
      return { outcome: 'signed_in' }
    }

    // Fallback: match by Supabase auth UID — works when users.id = auth.uid()
    // (password-login users created via the platform, not admin-created)
    const { data: { user: authUser } } = await supabase.auth.getUser()
    if (authUser?.id) {
      const { data: byId } = await supabase
        .from('users')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle()

      if (byId) {
        dispatch({ type: 'SIGNED_IN', user: byId as User })
        void captureIp()
        return { outcome: 'signed_in' }
      }
    }

    // Valid Supabase auth session but no accessible app user — either the
    // account doesn't exist, or (since a suspended user's own RLS lookups
    // above now resolve to nothing) it's suspended. Check specifically so we
    // can tell the person why, instead of a silent bounce back to login.
    const { data: statusCheck } = await supabase.rpc('check_account_status', { p_email: authEmail })
    await supabase.auth.signOut()
    const blockedMessage = statusCheck === 'suspended'
      ? 'Your account has been suspended. Contact your Administrator for access.'
      : statusCheck === 'pending_payment'
      ? 'Payment for this workspace has not been completed. Please finish checkout to activate your account.'
      : undefined
    dispatch({ type: 'SIGNED_OUT', blockedMessage })
    return blockedMessage ? { outcome: 'blocked', message: blockedMessage } : { outcome: 'not_found' }
  }, [])

  useEffect(() => {
    // Magic-link bridge: with the client's default implicit flow, Supabase
    // delivers the session as a #access_token=...&type=magiclink hash
    // fragment. HashRouter would otherwise read that fragment as a route
    // path (it has no leading "/") and never let Supabase parse it. So the
    // redirect lands on a dedicated path first; index.html/404.html's inline
    // bridge scripts stash the raw hash here before React boots, then send
    // the browser to a clean "/" with no token noise in the URL. We finish
    // the job by establishing the session ourselves — the onAuthStateChange
    // listener below then picks up the resulting SIGNED_IN event normally.
    const storedMagicLink = sessionStorage.getItem('dt_magiclink')
    if (storedMagicLink) {
      sessionStorage.removeItem('dt_magiclink')
      const hp = new URLSearchParams(storedMagicLink)
      const accessToken = hp.get('access_token') ?? ''
      const refreshToken = hp.get('refresh_token') ?? ''
      if (accessToken && refreshToken) {
        void supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      }
    }

    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user?.email) void loadUser(session.user.email)
      else dispatch({ type: 'SIGNED_OUT' })
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      // Password recovery: Supabase auto-exchanges the ?code= from the email link.
      // Don't treat this as a normal sign-in — redirect to the reset page instead.
      if (_e === 'PASSWORD_RECOVERY') {
        if (!window.location.hash.startsWith('#/reset-password')) {
          window.location.replace(window.location.origin + '/#/reset-password')
        }
        return
      }
      if (session?.user?.email) void loadUser(session.user.email)
      else dispatch({ type: 'SIGNED_OUT' })
    })

    return () => subscription.unsubscribe()
  }, [loadUser])

  // Magic-link sign-in (OTP).
  // Redirects to a dedicated path (not the bare origin) so the inline bridge
  // scripts in index.html/public/404.html can recognize it and stash the
  // implicit-flow #access_token hash before HashRouter ever sees it — see
  // the bootstrap effect above for the other half of this flow.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const signIn = useCallback(async (email: string, _subAccount: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      email: email.toLowerCase().trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/magic-link` },
    })
    return { error: error?.message ?? null }
  }, [])

  // Email + password sign-in
  // Promise.race with a 15-second timeout prevents the button from hanging
  // forever when the Supabase endpoint is unreachable (network issue, DNS, etc.)
  const signInWithPassword = useCallback(async (
    email: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _subAccount: string,
    password: string,
  ): Promise<{ error: string | null }> => {
    type Result = { error: string | null }

    const timeout: Promise<Result> = new Promise(resolve =>
      setTimeout(
        () => resolve({ error: 'Login request timed out. Check your internet connection and try again.' }),
        15_000,
      )
    )

    const auth: Promise<Result> = supabase.auth.signInWithPassword({
      email: email.toLowerCase().trim(),
      password,
    }).then(async ({ error }) => {
      if (error) {
        if (error.message.includes('Invalid login credentials')) {
          return { error: 'Incorrect password. Use "Forgot password?" to set one, or sign in with a magic link.' }
        }
        return { error: error.message }
      }

      // Supabase auth succeeded. Resolve the app-level account lookup here,
      // synchronously with this call, instead of guessing from a fixed
      // timer — loadUser can legitimately take longer than any fixed window
      // (cold DB connection, network latency) without the account actually
      // being missing. (onAuthStateChange also fires and calls loadUser
      // again independently; that's redundant but harmless.)
      const result = await loadUser(email.toLowerCase().trim())
      if (result.outcome === 'not_found') {
        return { error: 'Account not found in the system. Try a magic link or contact your administrator.' }
      }
      if (result.outcome === 'blocked') {
        return { error: result.message }
      }
      return { error: null }
    })

    return Promise.race([auth, timeout])
  }, [loadUser])

  // Send password reset email.
  // No custom redirectTo — Supabase uses the project's configured Site URL
  // (https://digitracker-app.digi5y.co), which requires no allowlist entry.
  // Supabase JS auto-exchanges the PKCE code on load and fires PASSWORD_RECOVERY.
  // The onAuthStateChange handler above catches that and redirects to /#/reset-password.
  const sendPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(
      email.toLowerCase().trim(),
      { redirectTo: `${window.location.origin}/auth/reset` },
    )
    return { error: error?.message ?? null }
  }, [])

  const signOut = useCallback(async () => {
    setVisitingAccount(null)
    setViewAsUser(null)
    await supabase.auth.signOut()
    dispatch({ type: 'SIGNED_OUT' })
  }, [])

  const refreshUser = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user?.email) await loadUser(session.user.email)
  }, [loadUser])

  const visitSubAccount = useCallback((account: SubAccount) => setVisitingAccount(account), [])
  const exitVisit       = useCallback(() => setVisitingAccount(null), [])
  const startViewAs     = useCallback((targetUser: User) => {
    setVisitingAccount(null)
    setViewAsUser(targetUser)
  }, [])
  const exitViewAs      = useCallback(() => setViewAsUser(null), [])
  const isSuperAdmin    = state.user?.role === 'Super-Admin'

  let effectiveUser: User | null = state.user
  if (viewAsUser) {
    effectiveUser = viewAsUser
  } else if (visitingAccount && state.user) {
    effectiveUser = { ...state.user, sub_account: visitingAccount.code, role: 'Admin' }
  }
  const isAssociate = effectiveUser?.role === 'Associate'

  return (
    <AuthContext.Provider value={{
      user: effectiveUser,
      loading: state.loading,
      accountBlockedMessage: state.accountBlockedMessage,
      isSuperAdmin,
      isAssociate,
      visitingAccount,
      visitSubAccount,
      exitVisit,
      viewAsUser,
      startViewAs,
      exitViewAs,
      signIn,
      signInWithPassword,
      sendPasswordReset,
      signOut,
      refreshUser,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
