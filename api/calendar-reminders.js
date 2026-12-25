import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const CRM_OWNER_UID = process.env.CRM_OWNER_UID || '';
const ALLOWED_HOST = 'zgbzjeiprratbyjnsbge.supabase.co';

function bodyOf(req) {
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return req.body || {};
}

function bearer(req) {
  const value = String(req.headers.authorization || '');
  return value.startsWith('Bearer ') ? value.slice(7).trim() : '';
}

function validUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));
}

function configured() {
  let parsed;
  try { parsed = new URL(SUPABASE_URL); } catch { return false; }
  return parsed.href === 'https://' + ALLOWED_HOST + '/' && validUuid(CRM_OWNER_UID)
    && Boolean(SUPABASE_ANON_KEY) && Boolean(SUPABASE_SERVICE_KEY);
}

async function approvedOwner(req) {
  const token = bearer(req);
  if (!token || !configured()) return false;
  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await authClient.auth.getUser(token);
  return !error && data?.user?.id?.toLowerCase() === CRM_OWNER_UID.toLowerCase();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!configured()) return res.status(503).json({ error: 'Server not configured' });
  if (!(await approvedOwner(req))) return res.status(401).json({ error: 'Unauthorized' });

  const body = bodyOf(req);
  if (!body || !['replace', 'cancel'].includes(body.action)) return res.status(400).json({ error: 'Invalid action' });

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
  const result = body.action === 'replace'
    ? await supabase.rpc('replace_event_reminder', {
      ...(body.data || {}),
      p_owner_id: CRM_OWNER_UID,
    })
    : await supabase.rpc('cancel_event_reminders', {
      p_event_id: String(body.eventId || ''),
      p_owner_id: CRM_OWNER_UID,
    });

  if (result.error) return res.status(400).json({ error: result.error.message });
  return res.status(200).json({ ok: true, data: result.data });
}
