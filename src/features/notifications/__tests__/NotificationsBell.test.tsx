// @ts-nocheck -- test doubles the Supabase query builder.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

const mocked = vi.hoisted(() => {
  const state = {
    result: {
      data: [{ id: 'n1', user_id: 'u1', type: 'leave_approved', message: 'Alex’s leave was approved', read: false, created_at: '2026-01-01' }],
      error: null,
    },
  }
  const query = {
    select: vi.fn(),
    update: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(() => Promise.resolve(state.result)),
    then: (resolve, reject) => Promise.resolve(state.result).then(resolve, reject),
  }
  query.select.mockReturnValue(query)
  query.update.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.order.mockReturnValue(query)

  const channel = {
    on: vi.fn(),
    subscribe: vi.fn(callback => {
      callback?.('SUBSCRIBED')
      return channel
    }),
  }
  channel.on.mockReturnValue(channel)

  return { state, query, channel, removeChannel: vi.fn() }
})

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => mocked.query),
    channel: vi.fn(() => mocked.channel),
    removeChannel: mocked.removeChannel,
  },
}))

import { NotificationsBell } from '../NotificationsBell'

describe('NotificationsBell', () => {
  it('loads notifications and marks them read only after the update succeeds', async () => {
    render(
      <MemoryRouter>
        <NotificationsBell />
      </MemoryRouter>,
    )

    const button = await screen.findByRole('button', { name: 'Notifications (1 unread)' })
    fireEvent.click(button)
    expect(await screen.findByText('Alex’s leave was approved')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Notifications (0 unread)' })).toBeInTheDocument()
    })
  })

  it('shows database errors instead of silently appearing empty', async () => {
    mocked.state.result = { data: null, error: { message: 'Database unavailable' } }
    render(
      <MemoryRouter>
        <NotificationsBell />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Notifications (0 unread)' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable')
  })
})
