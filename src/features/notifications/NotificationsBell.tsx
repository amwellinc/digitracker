import { useCallback, useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import type { Notification } from '@/types'
import { notifIcon } from './notifIcon'

export function NotificationsBell() {
  const { user } = useAuth()
  const channelId = useId()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Notification[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [realtimeError, setRealtimeError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!user) {
      setItems([])
      setLoadError(null)
      setRealtimeError(null)
      return
    }
    try {
      const { data, error: queryError } = await supabase.from('notifications').select('*')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(20)
      if (queryError) {
        setLoadError(queryError.message)
        return
      }
      setItems((data ?? []) as Notification[])
      setLoadError(null)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to load notifications.')
    }
  }, [user])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!user) return
    const ch = supabase.channel(`notifications-bell:${channelId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => void load())
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          setRealtimeError(null)
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeError('Live notification updates are temporarily unavailable. Reopen notifications to refresh.')
        }
      })
    return () => { void supabase.removeChannel(ch) }
  }, [user, load, channelId])

  const unread = items.filter(n => !n.read).length

  async function markAllRead() {
    if (!user || unread === 0) return
    try {
      const { error: updateError } = await supabase.from('notifications').update({ read: true })
        .eq('user_id', user.id).eq('read', false)
      if (updateError) {
        setLoadError(updateError.message)
        return
      }
      setItems(prev => prev.map(n => ({ ...n, read: true })))
      setLoadError(null)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to update notifications.')
    }
  }

  function toggleOpen() {
    setOpen(next => !next)
    if (!open) void load()
  }

  return (
    <div className="relative">
      <button onClick={toggleOpen} aria-label={`Notifications (${unread} unread)`}
        className="relative w-10 h-10 rounded-full hover:bg-gray-100 flex items-center justify-center">
        <span aria-hidden="true">🔔</span>
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-gray-200 rounded-xl shadow-xl z-50">
          <div className="flex items-center justify-between px-4 py-2 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-900">Notifications</p>
            <button onClick={() => void markAllRead()} className="text-xs text-violet-600 hover:text-violet-800">Mark all read</button>
          </div>
          {(loadError || realtimeError) && (
            <p role="alert" className="px-4 py-2 text-xs text-red-600">
              {loadError ?? realtimeError}
            </p>
          )}
          <ul className="max-h-96 overflow-y-auto divide-y divide-gray-100">
            {items.length === 0 && <li className="px-4 py-6 text-sm text-gray-400 text-center">No notifications yet</li>}
            {items.map(n => (
              <li key={n.id} className={`px-4 py-3 text-sm flex gap-2 ${n.read ? 'text-gray-500' : 'text-gray-900 bg-violet-50/40'}`}>
                <span aria-hidden="true">{notifIcon(n.type)}</span>
                {n.project_id
                  ? <Link to={`/projects/${n.project_id}`} onClick={() => setOpen(false)} className="hover:underline">{n.message}</Link>
                  : <span>{n.message}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
