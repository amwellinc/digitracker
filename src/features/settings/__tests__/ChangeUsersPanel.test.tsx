import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ChangeUsersPanel } from '../ChangeUsersPanel'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke } } }))

describe('ChangeUsersPanel', () => {
  it('updates the paid user count and reports the new seats', async () => {
    invoke.mockResolvedValue({ data: { success: true, seats: 25 }, error: null })
    const onChanged = vi.fn()
    render(<ChangeUsersPanel currentSeats={10} includedUsers={10} extraPerUserLabel="$5/month" onChanged={onChanged} />)

    expect(screen.getByText(/Each extra user is \$5\/month/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Update users' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Users'), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update users' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(25))
    expect(invoke).toHaveBeenCalledWith('update-seats', { body: { users: 25 } })
    expect(screen.getByRole('status')).toHaveTextContent('now has 25 users')
  })

  it('shows the server reason when it refuses', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'non-2xx', context: new Response(JSON.stringify({ error: 'You have 12 active users. Choose at least 12, or suspend some first.' }), { status: 400 }) } })
    render(<ChangeUsersPanel currentSeats={15} includedUsers={10} extraPerUserLabel="$5/month" onChanged={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Users'), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Update users' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Choose at least 12')
  })
})
