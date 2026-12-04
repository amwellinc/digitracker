import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { useRealtime } from '@/hooks/useRealtime'
import { Avatar } from '@/components/ui/Avatar'
import type { User } from '@/types'
import { UserActivityDrawer } from './UserActivityDrawer'
import { todayInTz } from '@/lib/timezone'
import { useSubAccountTimezone } from '@/hooks/useSubAccountTimezone'
import { getPresenceStatus, type PresenceStatus } from '@/lib/activity'

type Member = User & { isOnline: boolean; presence: PresenceStatus }

export function TeamAvatarRow() {
  const { user } = useAuth()
  const timezone = useSubAccountTimezone()
  const [members, setMembers] = useState<Member[]>([])
  const [selected, setSelected] = useState<Member | null>(null)

  const load = useCallback(async () => {
    if (!user) return
    const today = todayInTz(timezone)

    const { data: allReports } = await supabase.rpc('get_manager_downline')
    const users = (allReports ?? []).filter((u: User) => u.status === 'active')

    const { data: active } = await supabase
      .from('time_logs')
      .select('user_id, status, last_seen_at, last_activity_at')
      .eq('date', today)
      .in('status', ['working', 'lunch'])

    type ActiveRow = {
      user_id: string
      status: string
      last_seen_at: string | null
      last_activity_at: string | null
    }
    const activeMap = new Map((active ?? []).map((r: ActiveRow) => [r.user_id, r]))

    setMembers((users ?? []).map((u: User) => {
      const row = activeMap.get(u.id)
      const presence = getPresenceStatus(
        row?.status,
        row ? today : null,
        today,
        row?.last_seen_at,
        row?.last_activity_at,
      )
      return { ...u, isOnline: presence !== 'offline', presence }
    }))
  }, [user, timezone])

  useEffect(() => { void load() }, [load])

  const handleInsert = useCallback(() => { void load() }, [load])
  const handleUpdate = useCallback(() => { void load() }, [load])

  useRealtime({ table: 'time_logs', onInsert: handleInsert, onUpdate: handleUpdate })

  return (
    <>
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <p className="text-sm font-medium text-gray-500 mb-4">Team Status</p>
        <div className="flex items-center gap-5 flex-wrap">
          {members.map(m => (
            <button
              key={m.id}
              onClick={() => setSelected(m)}
              className="flex flex-col items-center gap-1.5 group"
            >
              <Avatar name={m.name} imageUrl={m.profile_image} size="lg" status={m.presence} />
              <span className="text-xs text-gray-600 max-w-[56px] truncate">
                {m.name.split(' ')[0]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {selected && <UserActivityDrawer user={selected} onClose={() => setSelected(null)} />}
    </>
  )
}
