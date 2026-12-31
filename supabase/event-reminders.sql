-- Upgrade for the existing Myles CRM schema. Run once in one transaction.
-- The original notes (including every checklist snapshot) are preserved.
create schema if not exists crm_private;
revoke all on schema crm_private from public, anon, authenticated;
alter function public.crm_prevent_owner_change() set search_path = '';
revoke execute on function public.crm_prevent_owner_change() from public, anon, authenticated;
revoke all on public.buddy_inbox_messages from public, anon, authenticated;

create unique index buddy_inbox_email_identity on public.buddy_inbox_messages(provider,email_id)
  where email_id is not null and email_id <> '';
alter table public.events
  add column end_date date,
  add column end_time text,
  add column all_day boolean not null default false,
  add column repeat_rule text not null default 'never' check (repeat_rule in ('never','daily','weekly','monthly','yearly')),
  add column contact_ids uuid[] not null default '{}',
  add column reminder_minutes integer check (reminder_minutes between 0 and 10080),
  add constraint valid_end check (end_date is null or end_date >= date);
alter table public.notes
  add column updated_at timestamptz not null default now(),
  add column list text not null default 'general',
  add column due_date date, add column due_time time,
  add column daily boolean not null default false,
  add column completed_on date,
  add column legacy_snapshot boolean not null default false;
create index notes_owner_due on public.notes(owner_id,due_date) where not legacy_snapshot;
create table public.calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  name text not null, url text not null check (url like 'https://%' and length(url)<=2048),
  events jsonb not null default '[]' check(jsonb_typeof(events)='array' and pg_column_size(events)<4194304),
  refreshed_at timestamptz, updated_at timestamptz not null default now(),
  unique(owner_id,url)
);
-- Import only the newest daily list per account and category.
with latest as (
  select distinct on (owner_id,title) owner_id,title,body from public.notes
  where title in ('Checklist: homework','Checklist: guitar','Checklist: bass','Checklist: double-bass',
    'Checklist: trumpet','Checklist: drums','Checklist: piano','Checklist: general')
  order by owner_id,title,created_at desc,id desc
)
insert into public.notes(owner_id,title,list,daily,completed_on)
select owner_id,item->>'text',substr(title,12),true,
  case when item->>'done'='true' then nullif(body::jsonb->>'day','')::date end
from latest cross join lateral jsonb_array_elements(body::jsonb->'items') item
where trim(item->>'text') <> '';
update public.notes set legacy_snapshot=true where title in ('Checklist: homework','Checklist: guitar','Checklist: bass','Checklist: double-bass','Checklist: trumpet','Checklist: drums','Checklist: piano','Checklist: general') and left(body,1)='{';

create function crm_private.touch_record() returns trigger language plpgsql set search_path='' as $$
begin
  if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id then
    raise exception 'Record identity is immutable';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['notes','events','contacts','calendar_feeds'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('create trigger crm_revision before update on public.%I for each row execute function crm_private.touch_record()',t);
    if t in ('notes','events','contacts') then
      execute format('alter policy %I on public.%I to authenticated using (owner_id=(select auth.uid()))', t||'_owner_select',t);
      execute format('alter policy %I on public.%I to authenticated using (owner_id=(select auth.uid()))', t||'_owner_delete',t);
      execute format('alter policy %I on public.%I to authenticated with check (owner_id=(select auth.uid()))',t||'_owner_insert',t);
      execute format('alter policy %I on public.%I to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()))',t||'_owner_update',t);
    else
      execute format('create policy owner_access on public.%I for all to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()))',t);
    end if;
  end loop;
end;
$$;
-- Server-only account binding for the personal inbox and legacy admin API.
create table public.crm_binding (
  singleton boolean primary key default true check(singleton),
  owner_id uuid not null references auth.users(id)
);
alter table public.crm_binding enable row level security;
revoke all on public.crm_binding from public,anon,authenticated,service_role;
grant select on public.crm_binding to service_role;
insert into public.crm_binding(owner_id)
select distinct owner_id from public.notes;

create table public.event_reminders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  event_version text not null,
  event_title text not null,
  event_date date not null,
  event_time text,
  event_timezone text not null default 'Australia/Adelaide',
  event_at timestamptz not null,
  event_location text,
  reminder text not null,
  reminder_minutes integer not null default 15,
  due_at timestamptz not null,
  email text not null,
  status text not null default 'pending',
  attempt_count integer not null default 0,
  locked_at timestamptz,
  idempotency_key text not null default gen_random_uuid()::text,
  claim_token text,
  sent_at timestamptz,
  send_error text,
  resend_id text,
  created_at timestamptz not null default now(),
  constraint event_reminders_minutes_check check (reminder_minutes between 0 and 10080),
  constraint event_reminders_status_check check (status in ('pending', 'processing', 'sent', 'failed', 'cancelled', 'expired'))
);


alter table public.event_reminders enable row level security;
revoke all on public.event_reminders from public,anon,authenticated,service_role;
grant select,update on public.event_reminders to service_role;
create unique index event_reminders_active_identity_idx on public.event_reminders(owner_id,event_id)
  where status in ('pending','processing');
create index event_reminders_due_idx on public.event_reminders(due_at) where status in ('pending','processing');
create index event_reminders_event_idx on public.event_reminders(event_id);
create index event_reminders_owner_idx on public.event_reminders(owner_id);

-- A private trigger changes the queue in the same transaction as the event.
-- Only the bound account can queue mail, only to its confirmed address.
create function crm_private.schedule_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient text; starts timestamptz;
begin
  if auth.uid() is not null and auth.uid() <> new.owner_id then raise exception 'Wrong account'; end if;
  update public.event_reminders set status='cancelled',claim_token=null,locked_at=null
    where owner_id=new.owner_id and event_id=new.id and status in ('pending','processing');
  if new.deleted_at is not null or new.reminder_minutes is null then return new; end if;
  select u.email into recipient from auth.users u join public.crm_binding b on b.owner_id=u.id
    where u.id=new.owner_id and u.email_confirmed_at is not null;
  if recipient is null then raise exception 'A confirmed workspace owner is required'; end if;
  starts := (new.date + coalesce(nullif(new.time,'')::time,time '06:30')) at time zone 'Australia/Adelaide';
  insert into public.event_reminders(owner_id,event_id,event_version,event_title,event_date,event_time,
    event_at,event_location,reminder,reminder_minutes,due_at,email)
  values(new.owner_id,new.id,gen_random_uuid()::text,new.title,new.date,new.time,starts,new.location,
    new.reminder_minutes||' minutes before',new.reminder_minutes,starts-make_interval(mins=>new.reminder_minutes),recipient);
  return new;
end;
$$;
revoke all on function crm_private.schedule_event() from public,anon,authenticated;
create trigger event_schedule after insert or update of title,date,time,location,reminder_minutes,deleted_at
on public.events for each row execute function crm_private.schedule_event();

create or replace function public.claim_due_event_reminders(
  p_now timestamptz default now(), p_limit integer default 25, p_lease_minutes integer default 10, p_grace_hours integer default 24
)
returns setof public.event_reminders
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'Invalid claim limit'; end if;
  if p_lease_minutes is null or p_lease_minutes < 1 or p_lease_minutes > 120 then raise exception 'Invalid lease'; end if;
  if p_grace_hours is null or p_grace_hours < 1 or p_grace_hours > 168 then raise exception 'Invalid grace window'; end if;

  update public.event_reminders
  set status = 'expired', locked_at = null, claim_token = null, send_error = 'Reminder expired after outage grace window'
  where status in ('pending', 'processing') and due_at < p_now - make_interval(hours => p_grace_hours);

  update public.event_reminders set status='failed', locked_at=null, claim_token=null
  where status='processing' and attempt_count>=3 and locked_at < p_now - make_interval(mins=>p_lease_minutes);

  return query
  with candidates as (
    select id from public.event_reminders
    where due_at <= p_now
      and event_at >= p_now - make_interval(hours => p_grace_hours)
      and attempt_count < 3
      and (status = 'pending' or (status = 'processing' and locked_at is not null and locked_at < p_now - make_interval(mins => p_lease_minutes)))
    order by due_at, created_at for update skip locked limit p_limit
  )
  update public.event_reminders r
  set status = 'processing', locked_at = p_now, claim_token = gen_random_uuid()::text,
      attempt_count = r.attempt_count + 1, send_error = null
  from candidates where r.id = candidates.id returning r.*;
end;
$$;

create or replace function public.complete_event_reminder(
  p_id uuid,
  p_claim_token text,
  p_success boolean,
  p_resend_id text default null,
  p_error text default null
)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_id is null or p_claim_token is null or length(trim(p_claim_token)) = 0 then
    raise exception 'Reminder completion identity is required';
  end if;
  if p_success is true then
    update public.event_reminders
    set status = 'sent', sent_at = now(), locked_at = null, claim_token = null,
        send_error = null, resend_id = p_resend_id
    where id = p_id and status = 'processing' and claim_token = p_claim_token;
  else
    update public.event_reminders
    set status = case when attempt_count >= 3 then 'failed' else 'pending' end,
        locked_at = null, claim_token = null, send_error = left(coalesce(p_error, 'Unknown send error'), 2000)
    where id = p_id and status = 'processing' and claim_token = p_claim_token;
  end if;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;


revoke all on function public.claim_due_event_reminders(timestamptz,integer,integer,integer) from public, anon, authenticated;
revoke all on function public.complete_event_reminder(uuid,text,boolean,text,text) from public, anon, authenticated;
grant execute on function public.claim_due_event_reminders(timestamptz,integer,integer,integer) to service_role;
grant execute on function public.complete_event_reminder(uuid,text,boolean,text,text) to service_role;
