import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'
import { useSubAccountTimezone } from './useSubAccountTimezone'
import { todayInTz } from '@/lib/timezone'

interface CaptureState {
  isCapturing: boolean
  error: string | null
}

// Poll every 30 s — well below Chrome's 1-min background-tab throttle floor
const POLL_MS = 30_000
const MIN_MS  = 11 * 60 * 1000
const MAX_MS  = 18 * 60 * 1000
// Screenshots are proof-of-work, not pixel-perfect: cap the width so a 4K
// window doesn't upload a multi-megabyte frame every capture.
const MAX_CAPTURE_WIDTH = 1600
const JPEG_QUALITY = 0.7
// One failed upload can be a network blip; two in a row means captures are
// not reaching the server, which the employee needs to know about.
const FAILURES_BEFORE_ALERT = 2

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
}

function randomDelay() {
  return MIN_MS + Math.floor(Math.random() * (MAX_MS - MIN_MS + 1))
}

export function useScreenCapture(onForcedClockOut: () => void) {
  const { user } = useAuth()
  const timezone = useSubAccountTimezone()
  const [state, setState] = useState<CaptureState>({ isCapturing: false, error: null })

  const streamRef        = useRef<MediaStream | null>(null)
  const videoRef         = useRef<HTMLVideoElement | null>(null)
  const canvasRef        = useRef<HTMLCanvasElement | null>(null)
  const intervalRef      = useRef<ReturnType<typeof setInterval> | null>(null)
  const nextCaptureTime  = useRef<number>(0)
  const busyRef          = useRef(false)
  const userRef          = useRef(user)
  const timezoneRef      = useRef(timezone)
  const visHandlerRef    = useRef<(() => void) | null>(null)
  const failuresRef      = useRef(0)

  useEffect(() => { userRef.current = user }, [user])
  useEffect(() => { timezoneRef.current = timezone }, [timezone])

  // ── core capture routine ────────────────────────────────────────────────
  const doCapture = useCallback(async () => {
    if (busyRef.current) return
    if (!streamRef.current || !videoRef.current || !canvasRef.current || !userRef.current) return

    busyRef.current = true
    const fail = (reason: string) => {
      failuresRef.current += 1
      if (failuresRef.current >= FAILURES_BEFORE_ALERT) {
        setState(prev => ({
          ...prev,
          error: `Screenshots are not being saved (${reason}). Keep this window shared and check your connection — your admin is alerted if captures stop.`,
        }))
      }
    }

    try {
      const video  = videoRef.current
      const canvas = canvasRef.current
      const u      = userRef.current

      const sourceWidth  = video.videoWidth  || 1280
      const sourceHeight = video.videoHeight || 720
      const scale = Math.min(1, MAX_CAPTURE_WIDTH / sourceWidth)
      canvas.width  = Math.round(sourceWidth * scale)
      canvas.height = Math.round(sourceHeight * scale)
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)

      const blob = await toJpeg(canvas)
      if (!blob) { fail('could not read the shared window'); return }
      const path = `${u.id}/${Date.now()}.jpg`

      const { error: uploadErr } = await supabase.storage
        .from('screenshots')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
      if (uploadErr) { fail(uploadErr.message); return }

      const { data: signed, error: signErr } = await supabase.storage
        .from('screenshots')
        .createSignedUrl(path, 60 * 60 * 24 * 30)
      if (signErr || !signed?.signedUrl) { fail(signErr?.message ?? 'no link returned'); return }

      const { error: insertErr } = await supabase.from('screenshots').insert({
        user_id:   u.id,
        url:       signed.signedUrl,
        timestamp: new Date().toISOString(),
        date:      todayInTz(timezoneRef.current),
      })
      if (insertErr) { fail(insertErr.message); return }

      failuresRef.current = 0
      setState(prev => (prev.error ? { ...prev, error: null } : prev))
    } catch (err) {
      fail(err instanceof Error ? err.message : 'unexpected error')
    } finally {
      busyRef.current = false
      // Always advance the schedule — the only place the chain is set
      nextCaptureTime.current = Date.now() + randomDelay()
    }
  }, [])

  const doCaptureRef = useRef(doCapture)
  useEffect(() => { doCaptureRef.current = doCapture }, [doCapture])

  // ── stop ───────────────────────────────────────────────────────────────
  const stop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    if (visHandlerRef.current) {
      document.removeEventListener('visibilitychange', visHandlerRef.current)
      visHandlerRef.current = null
    }
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    if (videoRef.current) {
      videoRef.current.srcObject = null
      videoRef.current.remove()
      videoRef.current = null
    }
    if (canvasRef.current) {
      canvasRef.current.remove()
      canvasRef.current = null
    }
    setState({ isCapturing: false, error: null })
  }, [])

  // ── start ──────────────────────────────────────────────────────────────
  const start = useCallback(async (): Promise<boolean> => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setState({
        isCapturing: false,
        error: 'Screen sharing is not available on this device. Please use Chrome, Edge, or Firefox on a desktop or laptop to clock in.',
      })
      return false
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'window' } as MediaTrackConstraints,
      })

      // The browser picker still determines which window is shared. Reject
      // tabs, full-screen capture, and unknown surfaces rather than claiming
      // browser-window recording when its scope cannot be verified.
      const surface = stream.getVideoTracks()[0]?.getSettings?.().displaySurface
      if (surface !== 'window') {
        stream.getTracks().forEach(t => t.stop())
        setState({
          isCapturing: false,
          error: 'Please share the browser window, not a tab or your entire screen. Click "Clock In" again and choose the browser window in the sharing dialog.',
        })
        return false
      }

      streamRef.current = stream
      failuresRef.current = 0

      if (!videoRef.current) {
        videoRef.current = document.createElement('video')
        videoRef.current.style.cssText =
          'position:fixed;opacity:0;pointer-events:none;width:1px;height:1px'
        document.body.appendChild(videoRef.current)
      }
      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas')
        canvasRef.current.style.cssText =
          'position:fixed;opacity:0;pointer-events:none;width:1px;height:1px'
        document.body.appendChild(canvasRef.current)
      }

      videoRef.current.srcObject = stream
      try { await videoRef.current.play() } catch { /* autoplay may be blocked */ }

      stream.getVideoTracks()[0].onended = () => {
        stop()
        onForcedClockOut()
      }

      // Schedule first capture 1 s after start
      nextCaptureTime.current = Date.now() + 1000

      // 30-second polling interval — fires well within browser throttle limits
      intervalRef.current = setInterval(() => {
        if (Date.now() >= nextCaptureTime.current) {
          void doCaptureRef.current()
        }
      }, POLL_MS)

      // Fire an extra tick at 1.2 s to capture the first screenshot immediately
      // without waiting up to 30 s for the first interval tick
      setTimeout(() => {
        if (Date.now() >= nextCaptureTime.current) {
          void doCaptureRef.current()
        }
      }, 1200)

      // When tab regains focus, immediately check if a capture is overdue.
      // This catches missed ticks from aggressive background-tab throttling.
      const visHandler = () => {
        if (document.visibilityState === 'visible' && Date.now() >= nextCaptureTime.current) {
          void doCaptureRef.current()
        }
      }
      visHandlerRef.current = visHandler
      document.addEventListener('visibilitychange', visHandler)

      setState({ isCapturing: true, error: null })
      return true
    } catch (err) {
      const errName = (err as Error)?.name
      let msg: string
      if (errName === 'NotAllowedError') {
        msg = 'Screen sharing access was denied. Click "Clock In" again, then select the browser window in the dialog that appears.'
      } else if (errName === 'NotSupportedError') {
        msg = 'Screen sharing is not supported on this browser. Please use Chrome, Edge, or Firefox on a desktop computer.'
      } else {
        msg = 'Screen sharing was cancelled. Click "Clock In" again and choose the browser window to share when prompted.'
      }
      setState({ isCapturing: false, error: msg })
      return false
    }
  }, [stop, onForcedClockOut])

  // ── cleanup on unmount ─────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
      if (visHandlerRef.current) {
        document.removeEventListener('visibilitychange', visHandlerRef.current)
      }
      streamRef.current?.getTracks().forEach(t => t.stop())
      if (videoRef.current) { videoRef.current.remove(); videoRef.current = null }
      if (canvasRef.current) { canvasRef.current.remove(); canvasRef.current = null }
    }
  }, [])

  return { ...state, start, stop }
}
