// Labels one screenshot with the app / website in use and a work category,
// for workspaces that opted in (sub_accounts.ai_screenshot_insights).
//
// Called by the screenshots_dispatch_insight database trigger via pg_net.
// Deployed --no-verify-jwt; the shared secret header (same Vault secret as
// send-notification-email) is the authentication boundary. Never called by
// browsers.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { INSIGHT_PROMPT, applyKeywordRules, bytesToBase64, parseInsight } from '../_shared/screenshotInsight.ts'

const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2023-06-01'
// Small, fast vision model: one call per screenshot (every 11-18 min).
const MODEL = 'claude-haiku-5-5'
const MAX_IMAGE_BYTES = 4_500_000

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const expected = Deno.env.get('NOTIFICATION_EMAIL_SECRET') ?? ''
  const provided = req.headers.get('x-notification-secret') ?? ''
  if (!expected || !safeEqual(provided, expected)) return json({ error: 'Forbidden' }, 403)

  let screenshotId: unknown
  try {
    ({ screenshotId } = await req.json())
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }
  if (typeof screenshotId !== 'string' || !screenshotId) return json({ error: 'screenshotId is required' }, 400)

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json({ error: 'ANTHROPIC_API_KEY is not set' }, 500)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const { data: shot, error: shotErr } = await admin
    .from('screenshots').select('id, user_id, url, timestamp').eq('id', screenshotId).maybeSingle()
  if (shotErr) return json({ error: shotErr.message }, 500)
  if (!shot) return json({ error: 'Screenshot not found' }, 404)

  const { data: owner } = await admin
    .from('users').select('sub_account').eq('id', shot.user_id).maybeSingle()
  const { data: workspace } = await admin
    .from('sub_accounts')
    .select('ai_screenshot_insights, productive_keywords, unproductive_keywords')
    .eq('code', owner?.sub_account ?? '').maybeSingle()
  // Re-check the opt-in: it may have been switched off since the trigger fired.
  if (!workspace?.ai_screenshot_insights) return json({ skipped: 'workspace has not enabled AI insights' })

  try {
    const imageRes = await fetch(shot.url)
    if (!imageRes.ok) return json({ error: `Could not load screenshot (${imageRes.status})` }, 502)
    const bytes = new Uint8Array(await imageRes.arrayBuffer())
    if (bytes.length > MAX_IMAGE_BYTES) return json({ skipped: 'screenshot too large' })

    const aiRes = await fetch(ANTHROPIC_MESSAGES_URL, {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 200,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: bytesToBase64(bytes) } },
            { type: 'text', text: INSIGHT_PROMPT },
          ],
        }],
      }),
    })
    if (!aiRes.ok) {
      const detail = await aiRes.text()
      console.error('classify-screenshot: AI request failed', aiRes.status, detail.slice(0, 300))
      return json({ error: `AI request failed (${aiRes.status})` }, 502)
    }
    const body = await aiRes.json() as { content?: { type: string; text?: string }[] }
    const text = body.content?.find(c => c.type === 'text')?.text ?? ''
    const insight = applyKeywordRules(
      parseInsight(text),
      workspace.productive_keywords ?? [],
      workspace.unproductive_keywords ?? [],
    )

    const { error: saveErr } = await admin.from('screenshot_insights').upsert({
      screenshot_id: shot.id,
      user_id: shot.user_id,
      sub_account: owner?.sub_account,
      captured_at: shot.timestamp,
      ...insight,
      model: MODEL,
    })
    if (saveErr) return json({ error: saveErr.message }, 500)
    return json({ ok: true, ...insight })
  } catch (err) {
    console.error('classify-screenshot failed', err)
    return json({ error: err instanceof Error ? err.message : 'Classification failed' }, 500)
  }
})
