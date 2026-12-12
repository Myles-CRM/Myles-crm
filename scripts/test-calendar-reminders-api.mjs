import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

process.env.SUPABASE_URL = 'https://zgbzjeiprratbyjnsbge.supabase.co/';
process.env.SUPABASE_ANON_KEY = 'anon-key';
process.env.CRM_OWNER_UID = 'a54d2b35-6388-44b5-b38c-a155682ab187';
process.env.SUPABASE_SERVICE_KEY = 'service-key';

const source = await readFile(new URL('../api/calendar-reminders.js', import.meta.url), 'utf8');
const moduleSource = source
  .replace("import { createClient } from '@supabase/supabase-js';", 'const createClient = (...args) => globalThis.__calendarTestCreateClient(...args);');
const { default: handler } = await import('data:text/javascript;base64,' + Buffer.from(moduleSource).toString('base64'));

function response() {
  return { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(v) { this.body = v; return this; } };
}

const calls = [];
globalThis.__calendarTestCreateClient = (url, key) => ({
  auth: { getUser(token) {
    calls.push({ type: 'auth', url, key, token });
    return Promise.resolve({ data: { user: { id: token === 'owner-token' ? process.env.CRM_OWNER_UID : '11111111-1111-4111-8111-111111111111' } }, error: null });
  } },
  rpc(name, params) { calls.push({ type: 'rpc', name, params, url, key }); return Promise.resolve({ data: true, error: null }); },
});

let res = response();
await handler({ method: 'POST', headers: {}, body: { action: 'cancel', eventId: 'evt-1' } }, res);
assert.equal(res.code, 401, 'missing user token must be rejected');
assert.equal(calls.filter((call) => call.type === 'rpc').length, 0, 'unauthorized request must not reach service RPC');

res = response();
await handler({ method: 'POST', headers: { authorization: 'Bearer other-token' }, body: { action: 'cancel', eventId: 'evt-1' } }, res);
assert.equal(res.code, 401, 'non-owner user must be rejected');
assert.equal(calls.filter((call) => call.type === 'rpc').length, 0, 'non-owner request must not reach service RPC');

res = response();
await handler({ method: 'POST', headers: { authorization: 'Bearer owner-token' }, body: { action: 'cancel', eventId: 'evt-1' } }, res);
assert.equal(res.code, 200, 'approved owner cancel should succeed');
const cancel = calls.find((call) => call.type === 'rpc' && call.name === 'cancel_event_reminders');
assert.equal(cancel.params.p_owner_id, process.env.CRM_OWNER_UID);
assert.equal(cancel.key, process.env.SUPABASE_SERVICE_KEY);

res = response();
await handler({ method: 'POST', headers: { authorization: 'Bearer owner-token' }, body: { action: 'replace', data: { p_event_id: 'evt-1', p_event_version: 'v1' } } }, res);
assert.equal(res.code, 200, 'approved owner replace should succeed');
const replace = calls.find((call) => call.type === 'rpc' && call.name === 'replace_event_reminder');
assert.equal(replace.params.p_owner_id, process.env.CRM_OWNER_UID);

console.log('Calendar reminder API owner authorization tests passed.');
