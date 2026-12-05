// In-app User Guide: content model and role filtering.

/** Who a section is written for. */
export type GuideAudience = 'admin' | 'manager' | 'staff'

export type GuideBlock =
  | { kind: 'p'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'list'; items: string[] }
  | { kind: 'tip'; text: string }
  | { kind: 'note'; text: string }

export interface GuideSection {
  id: string
  title: string
  /** One-line summary shown in the menu and search results. */
  summary: string
  blocks: GuideBlock[]
}

export interface GuideChapter {
  id: string
  title: string
  audience: GuideAudience[]
  sections: GuideSection[]
}

/** Which audiences a role may read. Admins see everything. */
export function audiencesForRole(role: string | null | undefined): GuideAudience[] {
  if (role === 'Admin' || role === 'Super-Admin') return ['admin', 'manager', 'staff']
  if (role === 'Manager') return ['manager', 'staff']
  return ['staff']
}

export function chaptersFor(chapters: GuideChapter[], audiences: GuideAudience[]): GuideChapter[] {
  return chapters.filter(c => c.audience.some(a => audiences.includes(a)))
}

function blockText(b: GuideBlock): string {
  return 'text' in b ? b.text : b.items.join(' ')
}

/** Case-insensitive search across titles, summaries and body text. */
export function searchGuide(chapters: GuideChapter[], query: string): GuideChapter[] {
  const q = query.trim().toLowerCase()
  if (!q) return chapters
  return chapters
    .map(c => ({
      ...c,
      sections: c.sections.filter(s =>
        `${s.title} ${s.summary} ${s.blocks.map(blockText).join(' ')}`.toLowerCase().includes(q)),
    }))
    .filter(c => c.sections.length > 0)
}
