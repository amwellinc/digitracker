import { beforeEach, describe, expect, it } from 'vitest'
import { applyBrandColor, isValidBrandColor, DEFAULT_COLOR } from '../theme'

describe('workspace brand color', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('style')
  })

  it('accepts only six-digit hex colors', () => {
    expect(isValidBrandColor('#0d9488')).toBe(true)
    expect(isValidBrandColor('#abc')).toBe(false)
    expect(isValidBrandColor('red')).toBe(false)
  })

  it('sets the brand color and its Tailwind palette channels', () => {
    applyBrandColor('#000000')

    expect(document.documentElement.style.getPropertyValue('--color-brand')).toBe('#000000')
    expect(document.documentElement.style.getPropertyValue('--color-brand-50')).toBe('245 245 245')
    expect(document.documentElement.style.getPropertyValue('--color-brand-600')).toBe('0 0 0')
    expect(document.documentElement.style.getPropertyValue('--color-brand-950')).toBe('0 0 0')
  })

  it('rejects invalid colors instead of applying them', () => {
    expect(() => applyBrandColor('#12')).toThrow('Brand color must be a six-digit hex color.')
  })

  it('uses the marketing-site palette (Portage, Purple Heart, Deep Purple) for the default brand color', () => {
    applyBrandColor(DEFAULT_COLOR)

    const css = document.documentElement.style
    expect(css.getPropertyValue('--color-brand')).toBe('#570861')
    expect(css.getPropertyValue('--color-brand-400')).toBe('163 124 240') // Portage #a37cf0
    expect(css.getPropertyValue('--color-brand-500')).toBe('104 43 215')  // Purple Heart #682bd7
    expect(css.getPropertyValue('--color-brand-600')).toBe('87 8 97')     // Deep Purple #570861
  })

  it('still derives the palette for a custom sub-account color', () => {
    applyBrandColor('#0d9488')
    expect(document.documentElement.style.getPropertyValue('--color-brand-600')).toBe('13 148 136')
    expect(document.documentElement.style.getPropertyValue('--color-brand-500')).not.toBe('104 43 215')
  })
})
