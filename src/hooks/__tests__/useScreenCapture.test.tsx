import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { useScreenCapture } from '../useScreenCapture'
import { supabase } from '@/lib/supabase'
import { AuthContext } from '@/features/auth/AuthContext'
import type { User } from '@/types'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    storage: {
      from: vi.fn().mockReturnValue({
        upload: vi.fn().mockResolvedValue({ data: { path: 'u/1.jpg' }, error: null }),
        createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'http://x.com/signed.jpg' }, error: null }),
      }),
    },
    from: vi.fn().mockReturnValue({
      insert: vi.fn().mockResolvedValue({ error: null }),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { timezone: 'Asia/Singapore' } }),
    }),
  },
}))

const mockUser: User = {
  id: 'u1', email: 'a@a.com', name: 'Alice', role: 'Staff',
  sub_account: 'AM333', manager_id: null, annual_leave: 14,
  time_off: 5, profile_image: null, reporting_time_in: '10:00',
  reporting_time_out: '19:00', country: 'SG', phone: null, status: 'active', created_at: '2026-01-01T00:00:00Z',
  appointed_as: null, address_line1: null, address_line2: null, address_city: null, address_pin_code: null,
  last_ip_address: null, last_ip_captured_at: null, emergency_contact_name: null, emergency_contact_phone: null,
  department_id: null,
}

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <AuthContext.Provider value={{
      user: mockUser, loading: false,
      accountBlockedMessage: null,
      isSuperAdmin: false,
      isAssociate: false,
      visitingAccount: null,
      visitSubAccount: vi.fn(),
      exitVisit: vi.fn(),
      viewAsUser: null,
      startViewAs: vi.fn(),
      exitViewAs: vi.fn(),
      signIn: vi.fn(), signInWithPassword: vi.fn(), sendPasswordReset: vi.fn(), signOut: vi.fn(), refreshUser: vi.fn(),
    }}>
      {children}
    </AuthContext.Provider>
  )
}

const windowTrack = {
  getSettings: vi.fn().mockReturnValue({ displaySurface: 'window' }),
  stop: vi.fn(),
  onended: null as null | (() => void),
}
const windowStream = {
  getVideoTracks: vi.fn().mockReturnValue([windowTrack]),
  getTracks: vi.fn().mockReturnValue([windowTrack]),
}

describe('useScreenCapture', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getDisplayMedia: vi.fn().mockResolvedValue(windowStream) },
      writable: true, configurable: true,
    })
    // jsdom doesn't implement HTMLVideoElement.play — stub it
    Object.defineProperty(HTMLVideoElement.prototype, 'play', {
      configurable: true,
      value: vi.fn().mockResolvedValue(undefined),
    })
  })
  afterEach(() => { vi.clearAllMocks() })

  it('initialises with isCapturing false', () => {
    const { result } = renderHook(() => useScreenCapture(vi.fn()), { wrapper })
    expect(result.current.isCapturing).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('requests and accepts a browser window', async () => {
    const { result } = renderHook(() => useScreenCapture(vi.fn()), { wrapper })
    await act(async () => { await result.current.start() })
    expect(result.current.isCapturing).toBe(true)
    expect(navigator.mediaDevices.getDisplayMedia).toHaveBeenCalledWith({
      video: { displaySurface: 'window' },
    })
  })

  it('rejects a shared tab and stops the stream', async () => {
    const tabTrack = { getSettings: vi.fn().mockReturnValue({ displaySurface: 'browser' }), stop: vi.fn(), onended: null }
    const tabStream = { getVideoTracks: vi.fn().mockReturnValue([tabTrack]), getTracks: vi.fn().mockReturnValue([tabTrack]) }
    vi.mocked(navigator.mediaDevices.getDisplayMedia).mockResolvedValueOnce(tabStream as never)

    const { result } = renderHook(() => useScreenCapture(vi.fn()), { wrapper })
    let ok = true
    await act(async () => { ok = await result.current.start() })
    expect(ok).toBe(false)
    expect(result.current.isCapturing).toBe(false)
    expect(result.current.error).toMatch(/browser window/i)
    expect(tabTrack.stop).toHaveBeenCalled()
  })

  it('rejects entire-screen sharing', async () => {
    const monitorTrack = { getSettings: vi.fn().mockReturnValue({ displaySurface: 'monitor' }), stop: vi.fn(), onended: null }
    const monitorStream = { getVideoTracks: vi.fn().mockReturnValue([monitorTrack]), getTracks: vi.fn().mockReturnValue([monitorTrack]) }
    vi.mocked(navigator.mediaDevices.getDisplayMedia).mockResolvedValueOnce(monitorStream as never)

    const { result } = renderHook(() => useScreenCapture(vi.fn()), { wrapper })
    let ok = true
    await act(async () => { ok = await result.current.start() })
    expect(ok).toBe(false)
    expect(result.current.isCapturing).toBe(false)
    expect(monitorTrack.stop).toHaveBeenCalled()
  })

  it('rejects streams when the browser does not report displaySurface', async () => {
    const unknownTrack = { getSettings: vi.fn().mockReturnValue({}), stop: vi.fn(), onended: null }
    const unknownStream = { getVideoTracks: vi.fn().mockReturnValue([unknownTrack]), getTracks: vi.fn().mockReturnValue([unknownTrack]) }
    vi.mocked(navigator.mediaDevices.getDisplayMedia).mockResolvedValueOnce(unknownStream as never)

    const { result } = renderHook(() => useScreenCapture(vi.fn()), { wrapper })
    let ok = true
    await act(async () => { ok = await result.current.start() })
    expect(ok).toBe(false)
    expect(result.current.isCapturing).toBe(false)
    expect(unknownTrack.stop).toHaveBeenCalled()
  })

  it('stop() sets isCapturing false', async () => {
    const { result } = renderHook(() => useScreenCapture(vi.fn()), { wrapper })
    await act(async () => { await result.current.start() })
    act(() => { result.current.stop() })
    expect(result.current.isCapturing).toBe(false)
  })

  describe('capturing frames', () => {
    beforeEach(() => {
      vi.useFakeTimers()
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        configurable: true, value: vi.fn().mockReturnValue({ drawImage: vi.fn() }),
      })
      Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
        configurable: true,
        value(cb: (b: Blob | null) => void) { cb(new Blob(['jpg'], { type: 'image/jpeg' })) },
      })
    })
    afterEach(() => { vi.useRealTimers() })

    it('uploads a JPEG blob without a base64 round trip', async () => {
      const { result } = renderHook(() => useScreenCapture(vi.fn()), { wrapper })
      await act(async () => { await result.current.start() })
      await act(async () => { await vi.advanceTimersByTimeAsync(1500) })

      const upload = vi.mocked(supabase.storage.from('screenshots').upload)
      expect(upload).toHaveBeenCalledTimes(1)
      expect(upload.mock.calls[0][1]).toBeInstanceOf(Blob)
      expect(result.current.error).toBeNull()
    })

    it('shows an error when screenshots repeatedly fail to upload', async () => {
      const upload = vi.mocked(supabase.storage.from('screenshots').upload)
      upload.mockResolvedValue({ data: null, error: { message: 'Bucket quota exceeded' } } as never)

      const { result } = renderHook(() => useScreenCapture(vi.fn()), { wrapper })
      await act(async () => { await result.current.start() })
      await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
      expect(result.current.error).toBeNull() // one failure can be a blip

      await act(async () => { await vi.advanceTimersByTimeAsync(19 * 60 * 1000) })
      expect(result.current.error).toMatch(/screenshots are not being saved/i)
      expect(result.current.error).toMatch(/Bucket quota exceeded/)
      expect(result.current.isCapturing).toBe(true)

      upload.mockResolvedValue({ data: { path: 'u/1.jpg' }, error: null } as never)
    })
  })
})
