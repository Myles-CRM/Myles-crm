import { createClient } from '@supabase/supabase-js';
import { tokenMatches } from '../lib/auth.js';
const allowed = {
  note: ['notes', 'title', 'body', 'list', 'due_date', 'due_time', 'daily'],
  contact: [
    'contacts',
    'first_name',
    'last_name',
    'phone',
    'email',
    'address',
    'profession',
    'notes',
  ],
  event: [
    'events',
    'title',
    'date',
    'time',
    'location',
    'end_date',
    'end_time',
    'all_day',
    'repeat_rule',
    'contact_ids',
    'reminder_minutes',
  ],
};
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  if (
    !tokenMatches(
      process.env.CRM_ADMIN_TOKEN,
      req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1],
    )
  )
    return res.status(401).json({ error: 'Unauthorized' });
  try {
    const { type, data } = req.body || {};
    if (!Object.hasOwn(allowed, type) || !data)
      return res.status(400).json({ error: 'Invalid record' });
    const [table, ...keys] = allowed[type];
    const client = createClient(
      process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_KEY,
      { auth: { persistSession: false } },
    );
    const { data: binding } = await client
      .from('crm_binding')
      .select('owner_id')
      .single();
    if (!binding) return res.status(503).json({ error: 'Account unavailable' });
    const fields = Object.fromEntries(
      keys.filter((k) => Object.hasOwn(data, k)).map((k) => [k, data[k]]),
    );
    if (type === 'note' && data.content && !data.title) {
      fields.title = String(data.content).split('\n')[0].slice(0, 160);
      fields.body = String(data.content);
    }
    if (!String(fields[keys[0]] || '').trim())
      return res.status(400).json({ error: 'Name required' });
    const { error, data: saved } = await client
      .from(table)
      .insert({ ...fields, owner_id: binding.owner_id })
      .select('id')
      .single();
    if (error) throw error;
    return res.status(200).json({ ok: true, id: saved.id });
  } catch {
    return res.status(400).json({ error: 'Could not save record' });
  }
}
