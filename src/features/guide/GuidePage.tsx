import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { GUIDE } from './content'
import { audiencesForRole, chaptersFor, searchGuide, type GuideAudience, type GuideBlock } from './guideTypes'
import { printGuide } from './printGuide'

const VIEW_LABEL: Record<GuideAudience, string> = { admin: 'Admin', manager: 'Manager', staff: 'Team member' }
// Viewing "as Manager" shows Manager + Team member chapters, etc.
const VIEW_AUDIENCES: Record<GuideAudience, GuideAudience[]> = {
  admin: ['admin', 'manager', 'staff'],
  manager: ['manager', 'staff'],
  staff: ['staff'],
}

function Block({ block }: { block: GuideBlock }) {
  switch (block.kind) {
    case 'p':
      return <p className="text-sm leading-relaxed text-slate-700">{block.text}</p>
    case 'steps':
      return (
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 marker:font-bold marker:text-violet-700">
          {block.items.map(i => <li key={i}>{i}</li>)}
        </ol>
      )
    case 'list':
      return (
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 marker:text-violet-400">
          {block.items.map(i => <li key={i}>{i}</li>)}
        </ul>
      )
    case 'tip':
      return <p className="rounded-lg border-l-4 border-violet-500 bg-violet-50 px-4 py-2.5 text-sm text-violet-900"><strong>Tip: </strong>{block.text}</p>
    case 'note':
      return <p className="rounded-lg border-l-4 border-amber-400 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"><strong>Note: </strong>{block.text}</p>
  }
}

export function GuidePage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const allowed = useMemo(() => audiencesForRole(user?.role), [user?.role])
  const roleView: GuideAudience = allowed[0]
  const [view, setView] = useState<GuideAudience>(roleView)
  const [query, setQuery] = useState('')
  const target = params.get('s')

  const chapters = useMemo(
    () => searchGuide(chaptersFor(GUIDE, VIEW_AUDIENCES[view].filter(a => allowed.includes(a))), query),
    [view, query, allowed],
  )

  useEffect(() => {
    if (!target) return
    const el = document.getElementById(`guide-${target}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [target, chapters])

  const heading = `DIGITRACKER User Guide — ${VIEW_LABEL[view]}`

  return (
    <main className="mx-auto max-w-6xl">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Help</p>
          <h1 className="font-heading text-2xl font-extrabold text-slate-900">DIGITRACKER User Guide</h1>
          <p className="mt-1 text-sm text-slate-500">How to set up and use DIGITRACKER — written for your role.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {allowed.length > 1 && (
            <div role="group" aria-label="Show the guide for" className="flex rounded-lg border border-slate-200 bg-white p-0.5">
              {allowed.map(a => (
                <button key={a} type="button" aria-pressed={view === a} onClick={() => setView(a)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${view === a ? 'bg-brand-gradient text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
                  {VIEW_LABEL[a]}
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={() => printGuide(chaptersFor(GUIDE, VIEW_AUDIENCES[view].filter(a => allowed.includes(a))), heading)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            🖨 Print / Save as PDF
          </button>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Guide contents" className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto">
          <label htmlFor="guide-search" className="sr-only">Search the guide</label>
          <input id="guide-search" type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Search the guide…"
            className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" />
          <ol className="space-y-3 text-sm">
            {chapters.map((c, i) => (
              <li key={c.id}>
                <span className="font-bold text-slate-800">{i + 1}. {c.title}</span>
                <ul className="mt-1 space-y-0.5 border-l border-slate-200 pl-3">
                  {c.sections.map(s => (
                    <li key={s.id}>
                      <button type="button" onClick={() => setParams({ s: s.id }, { replace: true })}
                        className={`text-left text-xs hover:text-violet-700 ${target === s.id ? 'font-semibold text-violet-700' : 'text-slate-600'}`}>
                        {s.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </nav>

        <div className="space-y-10">
          {chapters.length === 0 && <p className="text-sm text-slate-500">Nothing matches “{query}”. Try another word.</p>}
          {chapters.map((c, i) => (
            <section key={c.id} aria-labelledby={`chapter-${c.id}`} className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 id={`chapter-${c.id}`} className="font-heading text-xl font-extrabold text-slate-900">{i + 1}. {c.title}</h2>
              <div className="mt-4 space-y-8">
                {c.sections.map((s, j) => (
                  <article key={s.id} id={`guide-${s.id}`} className="scroll-mt-6 space-y-3">
                    <h3 className="text-base font-bold text-slate-900">{i + 1}.{j + 1} {s.title}</h3>
                    {s.blocks.map((b, k) => <Block key={k} block={b} />)}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  )
}
