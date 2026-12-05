import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { GUIDE } from './content'
import { audiencesForRole, chaptersFor } from './guideTypes'
import { printGuide } from './printGuide'

const ROLE_LABEL: Record<string, string> = {
  Admin: 'Admin', 'Super-Admin': 'Admin', Manager: 'Manager', Staff: 'Team member',
}

/** 📘 Guide menu in the top bar: chapters for the signed-in user's role. */
export function GuideMenu() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const chapters = chaptersFor(GUIDE, audiencesForRole(user?.role))
  const roleLabel = ROLE_LABEL[user?.role ?? ''] ?? 'Team member'

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="menu"
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-violet-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
        <span aria-hidden="true">📘</span>
        <span className="hidden sm:inline">Guide</span>
        <span className="sr-only sm:hidden">User guide</span>
      </button>

      {open && (
        <div role="menu" aria-label="User guide"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
          <div className="border-b border-gray-100 bg-violet-50/60 px-4 py-3">
            <p className="text-sm font-bold text-gray-900">User Guide</p>
            <p className="text-xs text-gray-500">Showing the guide for: <strong>{roleLabel}</strong></p>
          </div>
          <ul className="max-h-80 overflow-y-auto py-1">
            {chapters.map(c => (
              <li key={c.id}>
                <p className="px-4 pt-2 text-[11px] font-bold uppercase tracking-wide text-gray-400">{c.title}</p>
                {c.sections.slice(0, 4).map(s => (
                  <Link key={s.id} role="menuitem" to={`/guide?s=${s.id}`} onClick={() => setOpen(false)}
                    className="block px-4 py-1.5 text-sm text-gray-700 hover:bg-violet-50 hover:text-violet-800">
                    {s.title}
                  </Link>
                ))}
              </li>
            ))}
          </ul>
          <div className="flex gap-2 border-t border-gray-100 p-3">
            <Link role="menuitem" to="/guide" onClick={() => setOpen(false)}
              className="flex-1 rounded-lg bg-brand-gradient px-3 py-2 text-center text-xs font-semibold text-white hover:opacity-95">
              Open full guide
            </Link>
            <button role="menuitem" type="button"
              onClick={() => { setOpen(false); printGuide(chapters, `DIGITRACKER User Guide — ${roleLabel}`) }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">
              Print / PDF
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
