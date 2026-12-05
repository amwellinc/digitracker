import { describe, expect, it } from 'vitest'
import { applyKeywordRules, bytesToBase64, parseInsight } from '../screenshotInsight'

describe('parseInsight', () => {
  it('reads JSON even when wrapped in a code fence', () => {
    const text = '```json\n{"app_name":"Google Chrome","site":"https://www.docs.google.com/document/d/1","category":"productive","summary":"Editing a document"}\n```'
    expect(parseInsight(text)).toEqual({
      app_name: 'Google Chrome', site: 'docs.google.com', category: 'productive', summary: 'Editing a document',
    })
  })

  it('falls back to neutral and nulls on bad or missing fields', () => {
    expect(parseInsight('not json')).toEqual({ app_name: null, site: null, category: 'neutral', summary: null })
    expect(parseInsight('{"category":"evil","site":"not a domain"}').category).toBe('neutral')
    expect(parseInsight('{"site":"not a domain"}').site).toBeNull()
  })

  it('caps long fields', () => {
    expect(parseInsight(`{"summary":"${'x'.repeat(500)}"}`).summary).toHaveLength(120)
  })
})

describe('applyKeywordRules', () => {
  const base = { app_name: 'Chrome', site: 'youtube.com', category: 'neutral' as const, summary: null }

  it('lets the Admin override the AI', () => {
    expect(applyKeywordRules(base, [], ['youtube']).category).toBe('unproductive')
    expect(applyKeywordRules(base, ['youtube.com'], []).category).toBe('productive')
  })

  it('checks unproductive first and ignores blank keywords', () => {
    expect(applyKeywordRules(base, ['chrome'], ['youtube']).category).toBe('unproductive')
    expect(applyKeywordRules(base, [' '], ['']).category).toBe('neutral')
  })
})

describe('bytesToBase64', () => {
  it('encodes bytes', () => {
    expect(bytesToBase64(new Uint8Array([104, 105]))).toBe('aGk=')
  })
})
