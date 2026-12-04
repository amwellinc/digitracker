import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'
import { AuthContext } from '@/features/auth/AuthContext'

// AppRouter hard-codes HashRouter; swap in MemoryRouter so the test controls the start path.
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    HashRouter: ({ children }: { children: ReactNode }) => (
      <actual.MemoryRouter initialEntries={['/']}>{children}</actual.MemoryRouter>
    ),
  }
})

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }) },
  },
}))
vi.mock('@/features/auth/LoginPage', () => ({ LoginPage: () => <div>login-page</div> }))

import { AppRouter } from '../Router'

describe('App root for signed-out visitors', () => {
  it('sends guests straight to Log In instead of a second marketing landing page', () => {
    render(
      <AuthContext.Provider value={{
        user: null, loading: false, accountBlockedMessage: null, isSuperAdmin: false, isAssociate: false,
        visitingAccount: null, visitSubAccount: vi.fn(), exitVisit: vi.fn(),
        viewAsUser: null, startViewAs: vi.fn(), exitViewAs: vi.fn(),
        signIn: vi.fn(), signInWithPassword: vi.fn(), sendPasswordReset: vi.fn(),
        signOut: vi.fn(), refreshUser: vi.fn(),
      }}>
        <AppRouter />
      </AuthContext.Provider>
    )

    expect(screen.getByText('login-page')).toBeInTheDocument()
    expect(screen.queryByText(/tracked in real time/i)).not.toBeInTheDocument()
  })
})
