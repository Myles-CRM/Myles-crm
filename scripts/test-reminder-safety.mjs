import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { destination } from '../api/calendar-import.js';
import {
  occurrences,
  done,
  schedule,
  monthShift,
  shift,
  today,
  entries,
} from '../src/model.js';
import { parseFeed } from '../src/feeds.js';
import { createStore } from '../src/data.js';
const sql = await readFile(
  new URL('../supabase/event-reminders.sql', import.meta.url),
  'utf8',
);
for (const marker of [
  "security invoker set search_path = ''",
  'for update skip locked',
  'crm_private.schedule_event',
  'email_confirmed_at is not null',
  'claim_token = gen_random_uuid()',
  "status = 'expired'",
  'grant execute on function public.complete_event_reminder',
])
  assert.ok(sql.includes(marker), marker);
for (const role of ['anon', 'authenticated'])
  assert.doesNotMatch(sql, new RegExp('grant execute[^;]*to ' + role, 'i'));
assert.equal(monthShift('2028-01-31', 1), '2028-02-29');
assert.equal(shift('2026-10-04', 1), '2026-10-05');
assert.equal(today(new Date('2026-12-31T13:30:00Z')), '2027-01-01');
assert.equal(
  done({ daily: true, completed_on: '2027-01-01' }, '2027-01-02'),
  false,
);
assert.equal(
  done({ daily: false, completed_on: '2027-01-01' }, '2027-01-02'),
  true,
);
const event = {
  title: 'lesson',
  date: '2028-01-31',
  end_date: '2028-02-01',
  repeat_rule: 'monthly',
};
assert.deepEqual(
  occurrences(event, '2028-02-01', '2028-03-31').map((x) => x.occurs),
  ['2028-01-31', '2028-02-29', '2028-03-31'],
);
assert.equal(
  schedule([event], '2028-03-01', '2028-03-02').get('2028-03-01').length,
  1,
);
assert.equal(entries('work|5555', 'phone')[0].value, '5555');
assert.equal(
  entries('[{"label":"mobile","value":"0404"}]', 'phone')[0].value,
  '0404',
);
assert.equal(
  parseFeed(
    'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:s1\r\nSUMMARY:Music\r\nDTSTART:20261231T140000Z\r\nEND:VEVENT\r\nEND:VCALENDAR',
    'id',
  )[0].date,
  '2027-01-01',
);
const mock = async () => [{ address: '192.168.0.1' }];
await assert.rejects(
  destination('https://calendar.example.org/calendar.ics', mock),
);
await assert.rejects(
  destination('http://calendar.example.org/calendar.ics', mock),
);
assert.equal(
  (
    await destination('https://calendar.example.org/calendar.ics', async () => [
      { address: '8.8.8.8' },
    ])
  ).address,
  '8.8.8.8',
);
const fake = {
  from() {
    return this;
  },
  select() {
    return this;
  },
  eq() {
    return this;
  },
  order() {
    return this;
  },
  is() {
    return this;
  },
  range(i, j) {
    return {
      data: Array.from({ length: Math.min(517 - i, j - i + 1) }, (_, k) => ({
        id: i + k,
      })),
    };
  },
};
const store = createStore(fake, 'owner');
await store.load();
assert.equal(store.records.notes.length, 517);
console.log(
  'Date, schedule, checklist, contact, import, server permissions and pagination checks passed',
);

const { alertMinute } = await import('../src/model.js');
assert.equal(
  alertMinute({ occurs: '2026-10-04', time: '03:15', reminder_minutes: 30 }),
  '2026-10-04T01:45',
);
assert.equal(
  alertMinute({ occurs: '2026-12-31', time: '00:10', reminder_minutes: 30 }),
  '2026-12-30T23:40',
);
