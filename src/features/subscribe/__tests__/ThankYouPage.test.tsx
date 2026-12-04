import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { ThankYouPage } from '../ThankYouPage'

function renderAt(url: string) {
  return render(<MemoryRouter initialEntries={[url]}><ThankYouPage /></MemoryRouter>)
}

describe('ThankYouPage', () => {
  it('confirms payment and explains how a paid customer sets their password', () => {
    renderAt('/subscribe/thank-you?code=AMEGAGLO&plan=basic&planName=Standard')

    expect(screen.getByRole('heading', { name: 'Payment successful' })).toBeInTheDocument()
    expect(screen.getByText(/payment receipt and your account activation link/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Next: set your password' })).toBeInTheDocument()
    expect(screen.getByText(/Payment received — activate your DIGITRACKER account/)).toBeInTheDocument()
    expect(screen.getByText('AMEGAGLO')).toBeInTheDocument()
    expect(screen.getByText(/Forgot password\?/)).toBeInTheDocument()
  })

  it('keeps free sign-ups free of payment wording', () => {
    renderAt('/subscribe/thank-you?code=ACME&plan=free&planName=Free')

    expect(screen.getByRole('heading', { name: "You're all set!" })).toBeInTheDocument()
    expect(screen.queryByText('Payment')).not.toBeInTheDocument()
    expect(screen.getByText(/Welcome to DIGITRACKER — activate your account/)).toBeInTheDocument()
  })
})
