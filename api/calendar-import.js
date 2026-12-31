import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { createClient } from '@supabase/supabase-js';
const MAX = 1024 * 1024;
// Validate every resolved address, then pin the connection to a validated one.
// Never forward a bearer token, follow redirects, or log private calendar links.
export async function destination(raw, resolve = lookup) {
  if (typeof raw !== 'string' || raw.length > 2048) throw Error();
  const url = new URL(raw);
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    isIP(url.hostname.replace(/[\[\]]/g, '')) ||
    !url.hostname.includes('.')
  )
    throw Error();
  if (
    !url.hostname.endsWith('.daymap.net') &&
    !url.pathname.toLowerCase().endsWith('.ics')
  )
    throw Error();
  const results = await resolve(url.hostname, { all: true, family: 4 });
  if (
    !results.length ||
    results.some((r) => ipaddr.process(r.address).range() !== 'unicast')
  )
    throw Error();
  return { url, address: results[0].address };
}
function download({ url, address }) {
  return new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        agent: false,
        family: 4,
        lookup: (_host, _opts, cb) => cb(null, address, 4),
        signal: AbortSignal.timeout(12000),
        headers: { Accept: 'text/calendar' },
      },
      (res) => {
        if (
          res.statusCode !== 200 ||
          Number(res.headers['content-length']) > MAX
        ) {
          res.destroy();
          return reject(Error());
        }
        const chunks = [];
        let size = 0;
        res.on('error', reject);
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX) {
            res.destroy();
            reject(Error());
          } else chunks.push(chunk);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString();
          if (!/^BEGIN:VCALENDAR\s/i.test(text.trimStart()))
            return reject(Error());
          resolve(text);
        });
      },
    );
    req.on('error', reject);
  });
}
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return res.status(401).json({ error: 'Sign in required' });
  try {
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { auth: { persistSession: false } },
    );
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user?.email_confirmed_at)
      return res.status(401).json({ error: 'Sign in required' });
    const text = await download(await destination(req.body?.url));
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    return res.status(200).send(text);
  } catch {
    return res.status(400).json({ error: 'Calendar could not be imported' });
  }
}
