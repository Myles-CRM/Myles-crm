import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
const a = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
  b = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const sql = async (s) => (await db.query(s)).rows;
const first = async (s) => (await sql(s))[0];
try {
  await db.exec(`
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
grant usage on schema auth to authenticated;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
insert into auth.users values ('${a}','a@example.invalid',now()),('${b}','b@example.invalid',now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function public.crm_prevent_owner_change() returns trigger language plpgsql as $$begin return new;end;$$;
create table buddy_inbox_messages(id uuid primary key,provider text,email_id text);
${['notes', 'events', 'contacts']
  .map(
    (t) => `
create table ${t}(id uuid primary key default gen_random_uuid(),owner_id uuid not null default auth.uid() references auth.users(id), created_at timestamptz default now(),
${t === 'notes' ? 'title text not null,body text' : 'updated_at timestamptz default now(),deleted_at timestamptz,' + (t === 'contacts' ? 'first_name text,last_name text,phone text,email text,address text,profession text,notes text' : 'title text,date date,time text, location text')});
${['select', 'update', 'delete', 'insert'].map((op) => 'create policy ' + t + '_owner_' + op + ' on ' + t + ' for ' + op + ' to authenticated ' + (op === 'insert' ? 'with check' : 'using') + '(owner_id=auth.uid());').join('\n')}
`,
  )
  .join('\n')}
insert into notes(owner_id,title,body,created_at) values
('${a}','Checklist: homework','{"items":[{"text":"old"}]}',now()-interval '1 minute'),
('${a}','Checklist: homework','{"day":"2026-12-24","items":[{"text":"new","done":true}]}',now());
`);
  await db.exec(
    'begin;' +
      (await readFile(
        new URL('../supabase/event-reminders.sql', import.meta.url),
        'utf8',
      )) +
      '\ncommit;',
  );
  assert.equal(
    (await sql('select * from notes where legacy_snapshot')).length,
    2,
  );
  assert.deepEqual(
    await sql(
      'select title,list,completed_on::text from notes where not legacy_snapshot',
    ),
    [{ title: 'new', list: 'homework', completed_on: '2026-12-24' }],
  );
  const asUser = (id) =>
    db.exec(
      "reset role;set role authenticated;set request.jwt.claim.sub='" +
        id +
        "';",
    );
  await asUser(a);
  for (const [table, values] of Object.entries({
    notes: "(title,body) values('journal','body')",
    events:
      "(title,date,time,reminder_minutes,repeat_rule,end_date) values('lesson','2027-01-01','10:00',15,'weekly','2027-01-02')",
    contacts: "(first_name) values('Alex')",
    calendar_feeds: "(name,url) values('school','https://example.org/a.ics')",
  })) {
    const row = await first('insert into ' + table + values + ' returning *');
    assert.equal(row.owner_id, a);
    await asUser(b);
    assert.deepEqual(await sql('select * from ' + table), []);
    assert.deepEqual(
      await sql('update ' + table + ' set id=id returning id'),
      [],
    );
    assert.deepEqual(await sql('delete from ' + table + ' returning id'), []);
    await assert.rejects(
      sql(
        'insert into ' +
          table +
          '(owner_id,' +
          values.slice(1).replace('values(', "values('" + a + "',"),
      ),
      /row-level security/,
    );
    await asUser(a);
    await assert.rejects(
      sql('update ' + table + " set owner_id='" + b + "'"),
      /immutable/,
    );
    assert.equal(
      (
        await sql(
          'update ' +
            table +
            " set id=id where id='" +
            row.id +
            "' returning *",
        )
      ).length,
      1,
    );
    if (table !== 'events')
      assert.equal(
        (
          await sql(
            'delete from ' + table + " where id='" + row.id + "' returning id",
          )
        ).length,
        1,
      );
  }
  await assert.rejects(
    sql('select * from event_reminders'),
    /permission denied/,
  );
  await assert.rejects(
    sql('select * from claim_due_event_reminders()'),
    /permission denied/,
  );
  await assert.rejects(sql('select * from crm_binding'), /permission denied/);
  await db.exec('reset role;set role anon');
  for (const t of [
    'notes',
    'contacts',
    'events',
    'calendar_feeds',
    'event_reminders',
    'buddy_inbox_messages',
    'crm_binding',
  ])
    await assert.rejects(sql('select * from ' + t), /permission denied/);
  await db.exec('reset role;set role service_role');
  const job = await first(
    "select * from claim_due_event_reminders('2026-12-31T23:15Z')",
  );
  assert.equal(job.email, 'a@example.invalid');
  assert.equal(job.due_at.toISOString(), '2026-12-31T23:15:00.000Z');
  assert.deepEqual(
    await sql("select * from claim_due_event_reminders('2026-12-31T23:16Z')"),
    [],
  );
  await asUser(a);
  await sql("update events set title='updated',reminder_minutes=30");
  await db.exec('reset role;set role service_role');
  assert.equal(
    (
      await first(
        "select complete_event_reminder('" +
          job.id +
          "','" +
          job.claim_token +
          "',true) as ok",
      )
    ).ok,
    false,
  );
  assert.equal(
    (
      await first(
        "select count(*)::int n from event_reminders where status='pending'",
      )
    ).n,
    1,
  );
  await asUser(a);
  await sql('update events set deleted_at=now()');
  await db.exec('reset role');
  assert.equal(
    (
      await first(
        "select count(*)::int n from event_reminders where status='cancelled'",
      )
    ).n,
    2,
  );
  console.log(
    'Postgres upgrade, checklist migration, four CRUD paths, RLS, queue and cancellation passed',
  );
} catch (e) {
  console.error(e.message, e.position, e.where, e.stack?.slice(0, 500));
  process.exitCode = 1;
} finally {
  await db.close();
}
