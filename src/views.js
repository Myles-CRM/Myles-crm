import { esc, icon, tool, button, empty, search } from './ui.js';
import {
  today,
  shift,
  monthShift,
  dateOf,
  fmt,
  time,
  lists,
  nameOf,
  entries,
  schedule,
  done,
} from './model.js';
export const pages = {
  today: 'Today',
  calendar: 'Calendar',
  notes: 'Notes',
  contacts: 'Contacts',
  inbox: 'Buddy Inbox',
};
const add = (kind, label) => button('new-' + kind, label, 'add', 'primary');
const count = (n) => `<span class="count">${n}</span>`;
export function people(records) {
  return [...records.contacts].sort((a, b) =>
    nameOf(a).localeCompare(nameOf(b)),
  );
}
export function events(records) {
  return records.events.concat(
    records.calendar_feeds.flatMap((feed) =>
      feed.events
        .filter((e) => !e.hidden)
        .map((e) => ({ ...e, feed: feed.id, source: feed.name })),
    ),
  );
}
const avatar = (c) =>
  `<span class="avatar">${esc(((c.first_name || '')[0] || '') + (c.last_name?.[0] || ''))}</span>`;
function meets(n, d) {
  return n.daily ? !n.due_date || n.due_date <= d : n.due_date === d;
}
function noteRow(n) {
  const checked = done(n),
    late = !checked && !n.daily && n.due_date && n.due_date < today();
  const info = [
    lists[n.list] || 'General',
    n.daily ? 'Daily' : '',
    n.due_date && (!n.daily || n.due_date > today()) ? fmt(n.due_date) : '',
    n.due_time ? time(n.due_time) : '',
  ].filter(Boolean);
  return `<div class="note ${checked ? 'done' : ''}">
 <button class="tick" data-action="tick" data-id="${n.id}" role="checkbox" aria-checked="${checked}" aria-label="${esc(n.title)}">${checked ? icon('check', 15) : ''}</button>
 <button data-action="note" data-id="${n.id}"><strong>${esc(n.title)}</strong>${n.body ? `<span class="snippet">${esc(n.body)}</span>` : ''}<small class="${late ? 'late' : ''}">${esc(info.join(' · '))}</small></button></div>`;
}
const rowEvents = (items, contacts) =>
  items
    .map((e) => {
      const linked = contacts
        .filter((c) => e.contact_ids?.includes(c.id))
        .map(nameOf);
      const meta = [
        e.location,
        ...linked,
        e.source,
        e.repeat_rule && e.repeat_rule !== 'never' ? e.repeat_rule : '',
        e.reminder_minutes != null ? `Alert · ${e.reminder_minutes} min` : '',
      ].filter(Boolean);
      return `<button class="appointment ${e.feed ? 'imported' : ''}" data-action="${e.feed ? 'imported' : 'event'}" data-id="${esc(e.id)}">
 <span>${time(e.time)}${e.end_time ? `<small>${time(e.end_time)}</small>` : ''}</span><span><strong>${esc(e.title)}</strong><small>${esc(meta.join(' · '))}</small></span></button>`;
    })
    .join('');
const panel = (title, page, content) =>
  `<section class="panel"><div class="bar"><h2>${title}</h2><a aria-label="Open ${pages[page]}" href="${page}.html">${icon('right')}</a></div>${content}</section>`;
function week(day, map) {
  const first = shift(day, -((dateOf(day).getUTCDay() + 6) % 7));
  return `<div class="week">${Array.from({ length: 7 }, (_, i) => {
    const d = shift(first, i);
    return `<button data-action="day" data-id="${d}" class="${d === day ? 'active' : ''}" aria-pressed="${d === day}">${fmt(d, { weekday: 'short' })}<b>${+d.slice(-2)}</b><i class="${map.get(d)?.length ? 'dot' : ''}"></i></button>`;
  }).join('')}</div>`;
}
export function dashboard(s, r) {
  const d = s.day,
    now = today(),
    items = events(r),
    map = schedule(items, shift(d, -7), shift(d, 7));
  const tasks = r.notes
    .filter(
      (n) =>
        meets(n, d) ||
        (!n.daily && !done(n) && n.due_date && n.due_date < d && d === now),
    )
    .sort(sortNotes);
  const order = [...r.contacts]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 4);
  const alerts =
    d !== now
      ? []
      : Array.from(map.values())
          .flat()
          .filter((e) => {
            if (e.reminder_minutes == null) return false;
            const t = new Date(e.occurs + 'T' + (e.time || '06:30') + ':00Z');
            t.setUTCMinutes(t.getUTCMinutes() - e.reminder_minutes);
            return t.toISOString().slice(0, 10) === now;
          })
          .filter(
            (e, i, arr) =>
              arr.findIndex((x) => x.id === e.id && x.occurs === e.occurs) ===
              i,
          );
  return `<div class="heading"><div><p class="accent">${fmt(d, { weekday: 'long' })}</p><h1>${fmt(d, { day: 'numeric', month: 'long' })}</h1></div>
 <div class="actions">${d !== now ? button('day', 'Today', '', 'quiet', now) : ''}${button('new-note', 'Note', 'add', 'quiet')}${add('event', 'Event')}</div></div>
 ${week(d, map)}
 ${alerts
   .map((e) => {
     const at = new Date(e.occurs + 'T' + (e.time || '06:30') + ':00Z');
     at.setUTCMinutes(at.getUTCMinutes() - e.reminder_minutes);
     return button(
       'event',
       time(at.toISOString().slice(11, 16)) + ' · ' + e.title,
       'bell',
       'alert',
       e.id,
     );
   })
   .join('')}
 <div class="columns">${panel('Schedule', 'calendar', rowEvents(map.get(d) || [], r.contacts) || empty('calendar', 'No events', 'Add an event to this day.'))}
 ${panel('Checklist', 'notes', tasks.slice(0, 6).map(noteRow).join('') + (tasks.length > 6 ? `<a class="all-notes" href="notes.html">View all notes →</a>` : '') || empty('notes', 'Nothing due', 'Dated and daily notes appear here.'))}</div>
 <section class="panel"><div class="bar"><h2>Recent contacts</h2>${button('new-contact', 'Contact', 'add', 'link')}</div>
 <div class="recent">${order.map((c) => `<a href="contacts.html#${c.id}">${avatar(c)}<strong>${esc(nameOf(c))}</strong></a>`).join('') || '<small>Save a contact to find them here.</small>'}</div></section>`;
}
function sortNotes(a, b) {
  return (
    Number(done(a)) - Number(done(b)) ||
    (a.daily ? today() : a.due_date || 'z').localeCompare(
      b.daily ? today() : b.due_date || 'z',
    ) ||
    (a.due_time || '').localeCompare(b.due_time || '') ||
    b.updated_at.localeCompare(a.updated_at)
  );
}
const matches = (q, ...fields) =>
  fields.join(' ').toLowerCase().includes(q.trim().toLowerCase());
export function noteList(s, r) {
  const filtered = r.notes.filter((n) =>
    matches(s.query, n.title, n.body, lists[n.list]),
  );
  const groups = { all: 'All notes', due: 'Due today', ...lists };
  const inGroup = (n, id) =>
    id === 'all' || (id === 'due' ? meets(n, today()) : n.list === id);
  const visible = filtered.filter((n) => inGroup(n, s.list)).sort(sortNotes),
    open = visible.filter((n) => !done(n)),
    closed = visible.filter((n) => done(n));
  return `<div class="heading"><h1>Notes</h1>${add('note', 'New note')}</div>
 <div class="split"><aside>${search('Search notes')}<div class="groups">${Object.entries(
   groups,
 )
   .map(
     ([key, name]) =>
       `<button data-action="group" aria-pressed="${s.list === key}" data-id="${key}">${icon(key === 'due' ? 'today' : key === 'all' ? 'notes' : 'folder', 17)}${name}${count(filtered.filter((n) => inGroup(n, key) && !done(n)).length)}</button>`,
   )
   .join('')}</div></aside>
 <article><div class="bar"><h2>${groups[s.list]}</h2>${count(open.length)}</div>
 <form class="quick"><span>+</span><input aria-label="New checklist item" maxlength="10000" placeholder="Add a checklist item" required><button class="link">Add</button></form>
 <small>${lists[s.list] && s.list !== 'general' ? 'Quick additions repeat daily. ' : ' '}Daily ticks reset at midnight in Adelaide.</small>
 ${open.map(noteRow).join('') || empty('check', closed.length ? 'All caught up' : s.query ? 'No matching notes' : 'No notes yet')}
 ${closed.length ? `<details class="completed" ${s.completed ? 'open' : ''}><summary>Completed (${closed.length})</summary>${closed.map(noteRow).join('')}</details>` : ''}</article></div>`;
}
export function contacts(s, r) {
  const rows = people(r).filter((c) =>
    matches(
      s.query,
      nameOf(c),
      c.phone,
      c.email,
      c.address,
      c.profession,
      c.notes,
    ),
  );
  const c = rows.find((x) => x.id === s.person) || rows[0];
  let last = '';
  return `<div class="heading"><h1>Contacts</h1>${add('contact', 'New contact')}</div>
 <div class="split directory ${s.detail && c ? 'detail' : ''}"><aside>${search('Search contacts')}
 <div class="people">${
   rows
     .map((x) => {
       const letter = nameOf(x).slice(0, 1).toUpperCase(),
         first = letter !== last;
       last = letter;
       return `${first ? `<div class="letter">${esc(letter)}</div>` : ''}<button data-action="person" data-id="${x.id}" aria-pressed="${x.id === c.id}">${avatar(x)}<strong>${esc(nameOf(x))}</strong></button>`;
     })
     .join('') || '<p>No contacts found.</p>'
 }</div></aside>
 <article>${
   c
     ? `<div class="bar">${button('back', 'Contacts', 'left', 'back link')}<span></span>${button('contact', 'Edit', 'edit', 'link', c.id)}</div><div class="identity">${avatar(c)}<h2>${esc(nameOf(c))}</h2><p>${esc(c.profession)}</p></div>
 ${['phone', 'email', 'address']
   .map((k) =>
     entries(c[k], k)
       .map((item) => {
         const href =
           k === 'phone'
             ? 'tel:' + item.value.replace(/[^\d+]/g, '')
             : k === 'email'
               ? 'mailto:' + encodeURIComponent(item.value).replace('%40', '@')
               : '';
         return `<div class="field"><small>${esc(item.label)} ${k}</small>${href ? `<a href="${esc(href)}">${esc(item.value)}</a>` : esc(item.value)}</div>`;
       })
       .join(''),
   )
   .join('')}
 ${c.notes ? `<div class="field"><small>Notes</small>${esc(c.notes)}</div>` : ''}`
     : empty(
         'contacts',
         s.query ? 'No results' : 'No contacts yet',
         'Add a name, number or email address.',
       )
 }</article></div>`;
}
export function calendar(s, r) {
  const first = s.day.slice(0, 8) + '01',
    start = shift(first, -((dateOf(first).getUTCDay() + 6) % 7)),
    end = monthShift(first, 1);
  const dates = Array.from(
    { length: shift(start, 35) >= end ? 35 : 42 },
    (_, i) => shift(start, i),
  );
  const map = schedule(events(r), start, dates.at(-1)),
    day = s.day;
  const tasks = r.notes.filter((n) => !done(n) && (n.due_date || n.due_time));
  const dayItems = map.get(day) || [],
    taskItems = r.notes
      .filter(
        (n) => meets(n, day) && (!n.daily || n.due_time || n.due_date === day),
      )
      .sort(sortNotes);
  return `<div class="heading"><h1>${fmt(day, { month: 'long' })} <span>${day.slice(0, 4)}</span></h1>
 <div class="actions">${tool('prev', 'Previous month', 'left')}${button('day', 'Today', '', 'quiet', today())}${tool('next', 'Next month', 'right')}${add('event', 'Event')}</div></div>
 <div class="month-view"><div class="month">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<small>${d}</small>`).join('')}
 ${dates
   .map((d) => {
     const list = map.get(d) || [],
       notes = tasks.filter((n) => meets(n, d));
     return `<button data-action="day" aria-label="${fmt(d, { day: 'numeric', month: 'long', year: 'numeric' })}, ${list.length} events" data-id="${d}" aria-pressed="${d === day}" class="${d === today() ? 'now' : ''} ${d < first || d >= end ? 'outside' : ''}">
 <b>${+d.slice(-2)}</b><div>${list
   .slice(0, 2)
   .map(
     (e) => `<span class="${e.feed ? 'imported' : ''}">${esc(e.title)}</span>`,
   )
   .join(
     '',
   )}${notes.length ? `<span class="task">${esc(notes[0].title)}</span>` : ''}</div>${list.length > 2 ? `<small>+${list.length - 2}</small>` : ''}</button>`;
   })
   .join('')}</div>
 <article><div class="bar"><h2>${fmt(day, { weekday: 'short', day: 'numeric', month: 'short' })}</h2>${tool('new-event', 'New event', 'add')}</div>
 ${rowEvents(dayItems, r.contacts) || empty('calendar', 'No events')}
 ${taskItems.length ? `<h3>Checklist</h3>${taskItems.map(noteRow).join('')}` : ''}</article></div>
 <div class="bar imports"><h2>Calendars</h2><div class="actions">${r.calendar_feeds.length ? tool('sync-imports', 'Refresh calendars', 'refresh') : ''}${button('feed', 'Add calendar', 'link', 'link')}</div></div>
 ${r.calendar_feeds.map((f) => `<div class="bar"><span>${esc(f.name)} · ${f.events.filter((e) => !e.hidden).length} event${f.events.filter((e) => !e.hidden).length === 1 ? '' : 's'}</span>${tool('delete-feed', 'Remove calendar', 'trash', f.id)}</div>`).join('')}
 <details class="agenda"><summary>Month agenda</summary>${
   dates
     .filter((d) => d >= first && d < end && map.has(d))
     .map((d) => `<h3>${fmt(d)}</h3>${rowEvents(map.get(d), r.contacts)}`)
     .join('') || '<p>No scheduled events.</p>'
 }</details>`;
}
