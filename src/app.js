import { client, start } from './auth.js';
import { createStore } from './data.js';
import {
  lists,
  today,
  done,
  monthShift,
  zone,
  localMinute,
  alertMinute,
  schedule,
  shift,
} from './model.js';
import {
  pages,
  people,
  dashboard,
  calendar,
  noteList,
  contacts,
  events,
} from './views.js';
import { editNote, editContact, editEvent } from './editors.js';
import { legacy, restore } from './legacy.js';
import { refreshFeed } from './feeds.js';
import {
  logo,
  esc,
  $,
  icon,
  button,
  tool,
  message,
  modal,
  empty,
} from './ui.js';

try {
  localStorage.removeItem('crm_admin_passcode');
} catch {}
const page =
  {
    'calendar.html': 'calendar',
    'contacts.html': 'contacts',
    'notes.html': 'notes',
    'buddy-inbox.html': 'inbox',
  }[location.pathname.split('/').pop()] || 'today';
document.title = pages[page] + ' · Myles CRM';
start(workspace).catch(() => {
  $('#app').textContent =
    'Could not start your workspace. Please reload and sign in again.';
});
function workspace(user) {
  const store = createStore(client, user.id),
    r = store.records;
  const s = {
    day: today(),
    query: '',
    list: 'all',
    person: location.hash.slice(1),
    detail: !!location.hash,
    completed: false,
  };
  let loaded = false,
    loading = false,
    lastLoaded = 0,
    previousDay = today(),
    messages = [];
  const initials = user.email.slice(0, 1).toUpperCase();
  $('#app').innerHTML = `<div class="shell"><nav>
 <a class="brand" href="/">${logo}Myles CRM</a>
 ${Object.entries(pages)
   .map(
     ([id, label]) =>
       `<a href="${id === 'today' ? '/' : id === 'inbox' ? 'buddy-inbox.html' : id + '.html'}" class="${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(id, 21)}<span>${label}</span></a>`,
   )
   .join('')}
 <button class="account" data-action="settings"><span class="avatar">${esc(initials)}</span><span>Account<small>${esc(user.email)}</small></span>${icon('settings')}</button></nav>
 <main><header><strong>${pages[page]}</strong><span></span><div id="sync" role="status"></div>${tool('refresh', 'Refresh', 'refresh')}${tool('settings', 'Account settings', 'settings')}</header>
 <div id="notice" role="status"></div><div id="due" role="status"></div><div id="view"></div></main></div>`;
  const view = $('#view');
  function render() {
    if (!loaded) return;
    view.innerHTML = {
      today: dashboard,
      calendar,
      notes: noteList,
      contacts,
      inbox,
    }[page](s, r);
    $('.groups [aria-pressed=true]')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
    showDue();
    const field = $('.search input');
    if (field) field.value = s.query;
    const quick = $('.quick');
    if (quick) {
      quick.querySelector('input').value = s.draft || '';
      quick.onsubmit = async (e) => {
        e.preventDefault();
        const title = s.draft?.trim();
        if (!title || store.busy) return;
        quick.querySelector('input').disabled = true;
        try {
          await save(
            'notes',
            {
              title,
              list: lists[s.list] ? s.list : 'general',
              daily: !!lists[s.list] && s.list !== 'general',
              due_date: s.list === 'due' ? today() : null,
            },
            null,
            s.draftId,
          );
          $('.quick input').focus();
        } catch (err) {
          message(err.message, true);
          quick.querySelector('input').disabled = false;
        }
      };
      $('.completed')?.addEventListener('toggle', (e) => {
        s.completed = e.target.open;
      });
    }
  }
  function showDue() {
    const due = $('#due');
    if (!due || !loaded) return;
    const minute = localMinute(),
      day = minute.slice(0, 10);
    const notes = r.notes.filter(
      (n) =>
        !done(n) &&
        n.due_time?.slice(0, 5) === minute.slice(11) &&
        (n.daily ? !n.due_date || n.due_date <= day : n.due_date === day),
    );
    const upcoming = r.events.filter((e) => e.reminder_minutes != null);
    const planned = schedule(upcoming, day, shift(day, 8));
    const ringing = [
      ...new Map(
        [...planned.values()]
          .flat()
          .filter((e) => alertMinute(e) === minute)
          .map((e) => [e.id, e]),
      ).values(),
    ];
    due.innerHTML =
      notes
        .map((n) =>
          button('note', 'Due now · ' + n.title, 'bell', 'alert', n.id),
        )
        .join('') +
      ringing
        .map((e) =>
          button('event', 'Reminder · ' + e.title, 'bell', 'alert', e.id),
        )
        .join('');
  }
  function inbox() {
    return `<div class="heading"><h1>Buddy Inbox</h1></div><section class="panel">${messages.map((m) => `<details><summary>${esc(m.subject)}</summary><small>${esc(m.fromEmail)} · ${esc(new Date(m.receivedAt).toLocaleString())}</small><p>${esc(m.summary)}</p></details>`).join('') || empty('inbox', 'Inbox is empty')}</section>`;
  }
  async function load() {
    if (loading || store.busy || $('dialog')?.open) return;
    loading = true;
    $('#sync').textContent = 'Refreshing…';
    try {
      if (page === 'inbox') {
        const { data } = await client.auth.getSession();
        const response = await fetch('/api/buddy-inbox-list', {
          headers: { Authorization: 'Bearer ' + data.session.access_token },
          cache: 'no-store',
        });
        if (!response.ok) throw Error();
        messages = (await response.json()).messages;
      } else if (
        !(await store.load(
          page === 'contacts' || page === 'notes' ? [page] : undefined,
        ))
      )
        return;
      loaded = true;
      lastLoaded = Date.now();
      render();
      message('');
      $('#sync').innerHTML = icon('cloud', 17) + ' Synced';
      if (page === 'today' && legacy(user.id).length)
        message(
          'Older device records found. Open Account to review import options.',
          true,
        );
    } catch {
      $('#sync').textContent = 'Refresh failed';
      if (!loaded)
        view.innerHTML =
          empty(
            'refresh',
            'Could not load ' + pages[page],
            'Check your connection and try again.',
          ) + button('refresh', 'Retry', 'refresh', 'quiet');
      else message('Showing the last loaded records. Refresh to retry.', true);
    } finally {
      loading = false;
    }
  }
  async function save(t, fields, row, id) {
    $('#sync').textContent = 'Saving…';
    try {
      const saved = await store.save(t, fields, row, id);
      if (t === 'contacts') {
        s.person = fields ? saved.id : '';
        s.detail = !!fields;
        s.query = '';
      }
      if (t === 'notes' && !row) {
        if (id === s.draftId) {
          s.draft = '';
          s.draftId = null;
        }
        s.query = '';
        if (
          s.list !== 'all' &&
          s.list !== saved.list &&
          (s.list !== 'due' || saved.due_date !== today())
        )
          s.list = saved.list;
      }
      if (t === 'events' && fields) s.day = saved.date;
      try {
        render();
      } catch {
        $('#sync').textContent = 'Saved';
        message('Saved to Supabase. Refresh to display the changes.', true);
        return saved;
      }
      $('#sync').innerHTML = icon('cloud', 17) + ' Saved';
      message(fields ? 'Saved to Supabase' : 'Removed');
      return saved;
    } catch (e) {
      $('#sync').textContent = 'Check save';
      throw e;
    }
  }
  function account() {
    const sources = page === 'today' ? legacy(user.id) : [];
    const f = modal(
      'Account',
      `<p>${esc(user.email)}</p><small>Calendar and daily notes use Australia/Adelaide time.</small>
 <a href="/?change-password">Change password</a>
 ${page !== 'today' && legacy(user.id).length ? '<a href="/?restore">Review device import</a>' : ''}
 ${
   sources.length
     ? `<h3>Restore older records</h3><p>Import contacts, events, calendar links and pending checklists from this browser. Only restore your own data.</p>
 ${sources.some((x) => x.scope) ? button('owned', 'Import this account’s records', '', 'quiet') : ''}
 ${sources.some((x) => !x.scope) ? button('device', 'Import older unassigned records', '', 'quiet') : ''}`
     : ''
 }
 ${button('logout', 'Sign out', 'logout', 'danger')}`,
    );
    f.querySelector('[data-action="logout"]').onclick = async () => {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error)
        f.querySelector('.error').textContent =
          'Sign out failed. Please retry.';
    };
    f.querySelectorAll('[data-action="owned"],[data-action="device"]').forEach(
      (b) =>
        (b.onclick = async () => {
          if (!confirm('Copy these records into ' + user.email + '?')) return;
          b.disabled = true;
          try {
            await restore(user.id, store, b.dataset.action === 'owned');
            location.replace('/');
          } catch {
            f.querySelector('.error').textContent =
              'Import incomplete. Original data retained. Refresh before retrying.';
          }
        }),
    );
  }
  async function refreshImports(force = false) {
    const clock = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
    }).format(new Date());
    for (const feed of r.calendar_feeds) {
      if (
        !force &&
        (+clock < 5 ||
          (feed.refreshed_at && today(new Date(feed.refreshed_at)) === today()))
      )
        continue;
      try {
        await refreshFeed(client, save, feed);
      } catch {
        message(
          'Calendar refresh failed. The previous import is still available.',
          true,
        );
      }
    }
  }
  async function act(action, id) {
    if (action === 'settings') return account();
    if (action === 'refresh') return load();
    if (!loaded || store.busy) return;
    const find = (t) => r[t].find((x) => x.id === id);
    switch (action) {
      case 'day':
        s.day = id;
        break;
      case 'prev':
      case 'next':
        s.day = monthShift(s.day, action === 'next' ? 1 : -1);
        break;
      case 'group':
        s.list = id;
        break;
      case 'person':
        s.detail = true;
        s.person = id;
        break;
      case 'back':
        s.detail = false;
        break;
      case 'new-note':
      case 'note':
        return editNote(
          find('notes'),
          lists[s.list] ? s.list : 'general',
          save,
          action === 'new-note'
            ? page === 'today'
              ? s.day
              : s.list === 'due'
                ? today()
                : null
            : null,
        );
      case 'new-event':
      case 'event':
        return editEvent(find('events'), s.day, people(r), save);
      case 'new-contact':
      case 'contact':
        return editContact(find('contacts'), save);
      case 'tick': {
        const n = find('notes');
        return save('notes', { completed_on: done(n) ? null : today() }, n);
      }
      case 'feed':
        return modal(
          'Add calendar',
          '<label>Name<input name="name" required></label><label>Daymap or iCal link<input name="url" type="url" maxlength="2048" required placeholder="https://"></label><small>Private links and imported events will be saved to your account. Repeats cover the past year and next two years.</small>',
          (data) =>
            refreshFeed(client, save, {
              name: data.get('name'),
              url: data.get('url').trim(),
            }),
          null,
          'Import',
        );
      case 'sync-imports':
        return refreshImports(true);
      case 'delete-feed':
        if (confirm('Remove this calendar and its imported events?'))
          return save('calendar_feeds', null, find('calendar_feeds'));
        return;
      case 'imported': {
        const item = events(r).find((x) => x.feed && x.id === id),
          feed = r.calendar_feeds.find((x) => x.id === item.feed);
        return modal(
          item.title,
          `<p>${esc(item.location)} · ${esc(item.source)}</p>`,
          () =>
            save(
              'calendar_feeds',
              {
                events: feed.events.map((e) =>
                  e.id === id ? { ...e, hidden: true } : e,
                ),
              },
              feed,
            ),
          null,
          'Hide event',
        );
      }
      default:
        return;
    }
    render();
  }
  $('#app').onclick = (e) => {
    const b = e.target.closest('[data-action]');
    if (b)
      act(b.dataset.action, b.dataset.id).catch((error) =>
        message(error.message, true),
      );
  };
  view.oninput = (e) => {
    if (e.target.closest('.quick')) {
      s.draft = e.target.value;
      s.draftId = crypto.randomUUID();
    }
    if (e.target.closest('.search')) {
      const cursor = e.target.selectionStart;
      s.query = e.target.value;
      render();
      const field = $('.search input');
      field.focus();
      field.setSelectionRange(cursor, cursor);
    }
  };
  window.addEventListener('beforeunload', (e) => {
    if (
      store.busy ||
      s.draft ||
      ($('dialog')?.open && $('dialog form')?.dataset.dirty)
    ) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  window.addEventListener('online', load);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) showDue();
    if (!document.hidden && Date.now() - lastLoaded > 60000) load();
  });
  setInterval(() => {
    if (document.hidden || $('dialog')?.open || !loaded) return;
    showDue();
    if (previousDay !== today()) {
      if (s.day === previousDay) s.day = today();
      previousDay = today();
      render();
    }
    if (
      page === 'calendar' &&
      !store.busy &&
      new Date().getMinutes() % 15 === 0
    )
      refreshImports();
  }, 60000);
  load().then(() => {
    if (!loaded) return;
    if (page === 'calendar') refreshImports();
    if (page === 'today' && location.search === '?restore') account();
    const deepLink = {
      '#eventTitle': 'new-event',
      '#contactEditor': 'new-contact',
      '#noteTitle': 'new-note',
    }[location.hash];
    if (deepLink) act(deepLink, '');
  });
}
