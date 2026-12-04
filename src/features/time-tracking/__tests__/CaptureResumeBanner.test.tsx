import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import { CaptureResumeBanner } from '../CaptureResumeBanner'

describe('CaptureResumeBanner', () => {
  it('renders nothing when screen capture is running', () => {
    const { container } = render(
      <CaptureResumeBanner required={false} deadline={null} onResume={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('warns the employee with the minutes left and resumes on click', async () => {
    const onResume = vi.fn()
    render(<CaptureResumeBanner required deadline={Date.now() + 150_000} onResume={onResume} now={Date.now()} />)

    expect(screen.getByRole('alert')).toHaveTextContent(/screen sharing has stopped/i)
    expect(screen.getByRole('alert')).toHaveTextContent(/clocked out in 3 min/i)
    await userEvent.click(screen.getByRole('button', { name: /resume screen sharing/i }))
    expect(onResume).toHaveBeenCalledOnce()
  })
})
