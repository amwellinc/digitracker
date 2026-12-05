import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ActivityStatusNotice, IdlePrompt } from '../ActivityTracker'

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { onAuthStateChange: vi.fn() }, from: vi.fn(), rpc: vi.fn() },
}))

const idle = { id: 'i1', startedAt: '2026-12-08T02:00:00Z', endedAt: '2026-12-08T02:14:00Z', minutes: 14 }

describe('IdlePrompt', () => {
  it('asks whether idle time was work and sends the note', async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined)
    render(<IdlePrompt idle={idle} onAnswer={onAnswer} />)

    expect(screen.getByRole('dialog', { name: 'You were away for 14 min' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/What were you doing/), { target: { value: 'Client call' } })
    fireEvent.click(screen.getByRole('button', { name: 'Yes, I was working' }))

    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('worked', 'Client call'))
  })

  it('records a break without a note and shows save errors', async () => {
    const onAnswer = vi.fn().mockRejectedValue(new Error('Idle period not found or already answered'))
    render(<IdlePrompt idle={idle} onAnswer={onAnswer} />)

    fireEvent.click(screen.getByRole('button', { name: 'No, it was a break' }))

    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('break', undefined))
    expect(await screen.findByRole('alert')).toHaveTextContent('already answered')
  })
})

describe('ActivityStatusNotice', () => {
  it('offers a Turn on button when permission is needed', () => {
    const onEnable = vi.fn()
    render(<ActivityStatusNotice status="needs-permission" onEnable={onEnable} />)
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))
    expect(onEnable).toHaveBeenCalled()
  })

  it('explains unsupported browsers and blocked permission, and is silent when tracking', () => {
    const { rerender, container } = render(<ActivityStatusNotice status="unsupported" onEnable={vi.fn()} />)
    expect(screen.getByText(/needs Google Chrome or Microsoft Edge/)).toBeInTheDocument()
    rerender(<ActivityStatusNotice status="denied" onEnable={vi.fn()} />)
    expect(screen.getByText(/blocked in this browser/)).toBeInTheDocument()
    rerender(<ActivityStatusNotice status="tracking" onEnable={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
