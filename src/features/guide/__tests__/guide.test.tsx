import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { GUIDE } from '../content'
import { audiencesForRole, chaptersFor, searchGuide } from '../guideTypes'
import { guideHtml } from '../printGuide'
import { GuideMenu } from '../GuideMenu'
import { GuidePage } from '../GuidePage'

const auth = vi.hoisted(() => ({ role: 'Staff' }))
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1', role: auth.role, sub_account: 'AM333' } }) }))

describe('guide content', () => {
  it('has unique section ids and no empty chapters', () => {
    const ids = GUIDE.flatMap(c => c.sections.map(s => s.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const c of GUIDE) expect(c.sections.length).toBeGreaterThan(0)
  })

  it('shows each role only its chapters', () => {
    const titles = (role: string) => chaptersFor(GUIDE, audiencesForRole(role)).map(c => c.id)
    expect(titles('Staff')).toEqual(['getting-started', 'team', 'faq'])
    expect(titles('Manager')).toEqual(['getting-started', 'manager', 'team', 'faq'])
    expect(titles('Admin')).toEqual(GUIDE.map(c => c.id))
  })

  it('searches titles and body text', () => {
    const hits = searchGuide(GUIDE, 'off-in-lieu')
    expect(hits.flatMap(c => c.sections.map(s => s.id))).toContain('team-leave')
    expect(searchGuide(GUIDE, 'zzzz-nothing')).toEqual([])
  })

  it('escapes text in the printable version', () => {
    const html = guideHtml([{ id: 'x', title: '<b>T</b>', audience: ['staff'], sections: [
      { id: 's', title: 'S', summary: '', blocks: [{ kind: 'p', text: '<script>alert(1)</script>' }] },
    ] }], 'Guide')
    expect(html).not.toContain('<script>alert')
    expect(html).toContain('&lt;script&gt;')
  })
})

describe('GuideMenu', () => {
  it('lists only team-member chapters for Staff', () => {
    auth.role = 'Staff'
    render(<MemoryRouter><GuideMenu /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /guide/i }))
    const menu = screen.getByRole('menu', { name: 'User guide' })
    expect(within(menu).getByText('Team member')).toBeInTheDocument()
    expect(within(menu).getByText('Clocking in (and sharing your screen)')).toBeInTheDocument()
    expect(within(menu).queryByText('Setup checklist (about 15 minutes)')).not.toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Open full guide' })).toHaveAttribute('href', '/guide')
  })

  it('includes the admin setup for Admins', () => {
    auth.role = 'Admin'
    render(<MemoryRouter><GuideMenu /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: /guide/i }))
    expect(screen.getByText('Setup checklist (about 15 minutes)')).toBeInTheDocument()
  })
})

describe('GuidePage', () => {
  it('lets an Admin switch the view to what Team members see', () => {
    auth.role = 'Admin'
    render(<MemoryRouter><GuidePage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: /Admin: set up your workspace/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Team member' }))
    expect(screen.queryByRole('heading', { name: /Admin: set up your workspace/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Team members: your workday/ })).toBeInTheDocument()
  })

  it('has no view switcher for Staff and filters by search', () => {
    auth.role = 'Staff'
    render(<MemoryRouter><GuidePage /></MemoryRouter>)
    expect(screen.queryByRole('group', { name: 'Show the guide for' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Search the guide'), { target: { value: 'payslip' } })
    expect(screen.getAllByRole('heading', { name: /Profile, bank details, documents and payslips/ }).length).toBeGreaterThan(0)
    expect(screen.queryByRole('heading', { name: /Requesting leave/ })).not.toBeInTheDocument()
  })
})
