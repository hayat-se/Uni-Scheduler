// Sends an email copy of a notification through Resend.
//
// Called by a Database Webhook on INSERT into public.notifications
// (Dashboard -> Database -> Webhooks). The webhook must send the header
//   x-webhook-secret: <WEBHOOK_SECRET>
// See docs/DEPLOYMENT.md for the setup.
//
// Secrets: RESEND_API_KEY, EMAIL_FROM, APP_URL, WEBHOOK_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? ''
const EMAIL_FROM = Deno.env.get('EMAIL_FROM') ?? 'UniScheduler <onboarding@resend.dev>'
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/+$/, '')
const WEBHOOK_SECRET = Deno.env.get('WEBHOOK_SECRET') ?? ''

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Reserved test domains (like the accounts of supabase/test-accounts.sql) never get email
const isTestAddress = (email: string) =>
  /@(example\.(com|org|net)|[^@]*\.(test|example|invalid|localhost))$/i.test(email)

// Constant-time comparison of the shared secret
const sameSecret = (a: string, b: string) => {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (!WEBHOOK_SECRET || !sameSecret(req.headers.get('x-webhook-secret') ?? '', WEBHOOK_SECRET)) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const payload = await req.json().catch(() => null)
  const id = payload?.record?.id
  if (payload?.type !== 'INSERT' || payload?.table !== 'notifications' || !id) {
    return json({ skipped: 'not a new notification' })
  }
  if (!RESEND_API_KEY) return json({ skipped: 'RESEND_API_KEY is not set' })

  const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

  // Read the row again instead of trusting the payload
  const { data: note, error } = await db.from('notifications')
    .select('id, recipient_id, title, body, link, emailed_at').eq('id', id).maybeSingle()
  if (error) return json({ error: error.message }, 500)
  if (!note) return json({ skipped: 'notification not found' })
  if (note.emailed_at) return json({ skipped: 'already emailed' })

  const { data: user } = await db.from('users')
    .select('email, full_name, email_notifications, is_active').eq('id', note.recipient_id).maybeSingle()
  if (!user?.email || isTestAddress(user.email) || user.email_notifications === false || user.is_active === false) {
    return json({ skipped: 'recipient does not receive email' })
  }

  // Claim the row first so a retried webhook cannot send twice
  const { data: claimed } = await db.from('notifications')
    .update({ emailed_at: new Date().toISOString() }).eq('id', id).is('emailed_at', null).select('id')
  if (!claimed?.length) return json({ skipped: 'already emailed' })

  const link = APP_URL ? `${APP_URL}${note.link ? (note.link.startsWith('/') ? note.link : `/${note.link}`) : ''}` : ''
  const greeting = user.full_name ? `Hello ${user.full_name},` : 'Hello,'
  const text = `${greeting}\n\n${note.title}\n\n${note.body ?? ''}${link ? `\n\nOpen UniScheduler: ${link}` : ''}\n\nYou can turn these emails off from the notification bell.`
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111827;max-width:560px">
<p>${escapeHtml(greeting)}</p>
<h2 style="font-size:16px;margin:16px 0 8px">${escapeHtml(note.title)}</h2>
<p style="white-space:pre-line">${escapeHtml(note.body ?? '')}</p>
${link ? `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#2563eb;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none">Open UniScheduler</a></p>` : ''}
<p style="color:#6b7280;font-size:12px;margin-top:24px">You can turn these emails off from the notification bell.</p>
</div>`

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: EMAIL_FROM, to: [user.email], subject: note.title, text, html }),
  })
  if (!res.ok) {
    // Release the claim so the webhook's retry can try again
    await db.from('notifications').update({ emailed_at: null }).eq('id', id)
    return json({ error: `Resend: ${res.status} ${await res.text()}` }, 502)
  }
  return json({ sent: true })
})
