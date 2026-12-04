import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'

vi.mock('../AuthForm', () => ({ AuthForm: () => <div>auth-form</div> }))

import { AdminLoginPage } from '../AdminLoginPage'

describe('AdminLoginPage', () => {
  it('links "Back to digitracker.digi5y.co" to the marketing site', () => {
    render(<MemoryRouter><AdminLoginPage /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /back to digitracker\.digi5y\.co/i }))
      .toHaveAttribute('href', 'https://digitracker.digi5y.co')
  })
})
