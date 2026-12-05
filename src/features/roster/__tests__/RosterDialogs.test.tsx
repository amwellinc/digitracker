import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ShiftEditor } from '../ShiftEditor'
import { ShiftActionDialog } from '../ShiftActionDialog'
import { ShiftRequestsPanel, type ShiftRequest } from '../ShiftRequestsPanel'
import type { Shift } from '../rosterUtils'

const mocked = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn(), eq: vi.fn(), rpc: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      insert: mocked.insert,
      update: (row: unknown) => { mocked.update(row); return { eq: mocked.eq } },
      delete: () => ({ eq: mocked.eq }),
    })),
    rpc: mocked.rpc,
  },
}))

const SG = 'Asia/Singapore'
const people = [{ id: 'u1', name: 'Alice' }, { id: 'u2', name: 'Ben' }]
const shift: Shift = {
  id: 's1', user_id: 'u1', start_at: '2099-12-08T01:00:00.000Z', end_at: '2099-12-08T10:00:00.000Z',
  break_minutes: 60, title: 'Front desk', location: null, notes: null, status: 'published',
}

beforeEach(() => {
  mocked.insert.mockReset().mockResolvedValue({ error: null })
  mocked.update.mockReset()
  mocked.eq.mockReset().mockResolvedValue({ error: null })
  mocked.rpc.mockReset().mockResolvedValue({ data: null, error: null })
})

describe('ShiftEditor', () => {
  it('saves a new draft shift in the workspace timezone, overnight end on the next day', async () => {
    const onSaved = vi.fn()
    render(<ShiftEditor subAccount="AM333" timezone={SG} people={people} shift={null}
      defaults={{ date: '2026-12-08', userId: 'u2' }} onClose={vi.fn()} onSaved={onSaved} />)

    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '22:00' } })
    fireEvent.change(screen.getByLabelText(/^End/), { target: { value: '06:00' } })
    expect(screen.getByText('Ends the next day')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add as draft' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(mocked.insert).toHaveBeenCalledWith(expect.objectContaining({
      sub_account: 'AM333', user_id: 'u2', status: 'draft',
      start_at: '2026-12-08T14:00:00.000Z', end_at: '2026-12-08T22:00:00.000Z', break_minutes: 60,
    }))
  })

  it('warns that edits to a published shift are visible immediately', () => {
    render(<ShiftEditor subAccount="AM333" timezone={SG} people={people} shift={shift}
      defaults={{ date: '2099-12-08', userId: 'u1' }} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByText(/This shift is published/)).toBeInTheDocument()
    expect(screen.getByLabelText('Start')).toHaveValue('09:00')
  })
})

describe('ShiftActionDialog', () => {
  it('sends a swap request to the chosen coworker', async () => {
    const onDone = vi.fn()
    render(<ShiftActionDialog shift={shift} timezone={SG} currentUserId="u1" coworkers={people} onClose={vi.fn()} onDone={onDone} />)

    fireEvent.change(screen.getByLabelText('Coworker'), { target: { value: 'u2' } })
    expect(screen.queryByRole('option', { name: 'Alice' })).not.toBeInTheDocument() // can't swap with yourself
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(mocked.rpc).toHaveBeenCalledWith('request_shift_change',
      { p_shift_id: 's1', p_type: 'swap', p_target_user_id: 'u2', p_note: null })
  })

  it('offers pick-up for an open shift and shows server errors', async () => {
    mocked.rpc.mockResolvedValue({ data: null, error: { message: 'This shift is no longer open' } })
    render(<ShiftActionDialog shift={{ ...shift, user_id: null }} timezone={SG} currentUserId="u2" coworkers={people} onClose={vi.fn()} onDone={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Pick up this shift?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer open')
  })
})

describe('ShiftRequestsPanel', () => {
  const request: ShiftRequest = {
    id: 'r1', shift_id: 's1', requester_id: 'u1', type: 'drop', target_user_id: null, note: 'Doctor',
    status: 'pending', created_at: '', shift: { start_at: shift.start_at, end_at: shift.end_at, title: 'Front desk' },
  }
  const names = new Map(people.map(p => [p.id, p.name]))

  it('lets a manager approve', async () => {
    const onChanged = vi.fn()
    render(<ShiftRequestsPanel requests={[request]} names={names} timezone={SG} canDecide currentUserId="m1" onChanged={onChanged} />)
    expect(screen.getByText(/Drop shift/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(mocked.rpc).toHaveBeenCalledWith('decide_shift_request', { p_request_id: 'r1', p_approve: true })
  })

  it('lets the requester withdraw and hides when nothing is pending', async () => {
    const { rerender, container } = render(<ShiftRequestsPanel requests={[request]} names={names} timezone={SG} canDecide={false} currentUserId="u1" onChanged={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }))
    await waitFor(() => expect(mocked.rpc).toHaveBeenCalledWith('cancel_shift_request', { p_request_id: 'r1' }))
    rerender(<ShiftRequestsPanel requests={[{ ...request, status: 'approved' }]} names={names} timezone={SG} canDecide={false} currentUserId="u1" onChanged={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
