import { modal, options, esc, button, tool } from './ui.js';
import { lists, entries, nameOf, shift, distance } from './model.js';
const input = (label, key, value = '', type = 'text', attrs = '') =>
  `<label>${label}<input type="${type}" name="${key}" value="${esc(value)}" ${attrs}></label>`;
const area = (label, key, value) =>
  `<label>${label}<textarea name="${key}" rows="3">${esc(value)}</textarea></label>`;
const toggle = (label, key, on) =>
  `<label class="toggle"><input type="checkbox" name="${key}" ${on ? 'checked' : ''}>${label}</label>`;
function required(value) {
  if (!value?.trim()) throw Error('Please enter a name or title.');
  return value.trim();
}
export function editNote(n, list, save, defaultDate) {
  const id = crypto.randomUUID();
  modal(
    n ? 'Edit note' : 'New note',
    `
 ${input('Note', 'title', n?.title, 'text', 'autofocus required maxlength="10000" placeholder="What do you need to remember?"')}
 <label>List<select name="list">${options(lists, n?.list || list)}</select></label>
 ${area('Details', 'body', n?.body)}
 <div class="pair">${input('Due date', 'due', n?.due_date || defaultDate, 'date')}${input('Time', 'time', n?.due_time?.slice(0, 5), 'time')}</div>
 ${toggle('Repeat every day', 'daily', n?.daily ?? list !== 'general')}
 <small>Daily ticks reset at midnight in Adelaide. Dates appear in Today and Calendar.</small>
 `,
    (data) => {
      const due = data.get('due') || null,
        time = data.get('time') || null,
        daily = data.has('daily');
      if (time && !due && !daily) throw Error('Choose a date for this time.');
      return save(
        'notes',
        {
          title: required(data.get('title')),
          body: data.get('body'),
          list: data.get('list'),
          due_date: due,
          due_time: time,
          daily,
        },
        n,
        id,
      );
    },
    n ? () => save('notes', null, n) : null,
  );
}
const labels = {
  mobile: 'Mobile',
  home: 'Home',
  school: 'School',
  work: 'Work',
  company: 'Company',
  other: 'Other',
};
const fields = { phone: 'Phone', email: 'Email', address: 'Address' };
function entry(k, x) {
  return `<div class="entry"><select aria-label="${fields[k]} type" name="${k}Label">${options(labels, x?.label || (k === 'phone' ? 'mobile' : 'home'))}</select>
 <input aria-label="${fields[k]}" name="${k}" placeholder="${fields[k]}" type="${k === 'email' ? 'email' : k === 'phone' ? 'tel' : 'text'}" value="${esc(x?.value)}">${tool('minus', 'Remove ' + fields[k], 'close')}</div>`;
}
export function editContact(c, save) {
  const id = crypto.randomUUID();
  const form = modal(
    c ? 'Edit contact' : 'New contact',
    `
 <div class="pair">${input('First name', 'first_name', c?.first_name, 'text', 'required autofocus autocomplete="given-name"')}${input('Last name', 'last_name', c?.last_name, 'text', 'autocomplete="family-name"')}</div>
 ${area('Profession or role · one per line', 'profession', c?.profession)}
 ${Object.keys(fields)
   .map((k) => {
     const rows = entries(c?.[k], k);
     return `<section class="fields">${(rows.length ? rows : [null]).map((r) => entry(k, r)).join('')}${button('more', 'Add ' + fields[k].toLowerCase(), 'add', 'link', k)}</section>`;
   })
   .join('')}
 ${area('Contact notes', 'notes', c?.notes)}`,
    (data) => {
      const values = {
        first_name: required(data.get('first_name')),
        last_name: data.get('last_name').trim(),
        profession: data.get('profession'),
        notes: data.get('notes'),
      };
      for (const key of Object.keys(fields)) {
        const types = data.getAll(key + 'Label'),
          rows = data
            .getAll(key)
            .map((v, i) => ({ value: v.trim(), label: types[i] }))
            .filter((x) => x.value);
        values[key] =
          key === 'phone'
            ? JSON.stringify(rows)
            : rows.map((x) => x.label + '|' + x.value).join('\n');
      }
      return save('contacts', values, c, id);
    },
    c ? () => save('contacts', null, c) : null,
  );
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (b?.dataset.action === 'more') {
      b.insertAdjacentHTML('beforebegin', entry(b.dataset.id));
      b.previousElementSibling.querySelector('input').focus();
    }
    if (b?.dataset.action === 'minus') b.closest('.entry').remove();
  });
}
export function editEvent(ev, day, contacts, save) {
  const id = crypto.randomUUID();
  const date = ev?.date || day;
  const form = modal(
    ev
      ? ev.repeat_rule === 'never'
        ? 'Edit event'
        : 'Edit series'
      : 'New event',
    `
 ${input('Title', 'title', ev?.title, 'text', 'autofocus required maxlength="500" placeholder="Event title"')}
 ${input('Location or meeting link', 'location', ev?.location)}
 ${toggle('All day', 'all_day', ev?.all_day)}
 <div class="pair">${input('Starts', 'date', date, 'date', 'required')}${input('Time', 'start', ev?.time, 'time')}</div>
 <div class="pair">${input('Ends', 'end_date', ev?.end_date || date, 'date', 'required')}${input('End time', 'end', ev?.end_time, 'time')}</div>
 <label>Repeat<select name="repeat">${options({ never: 'Never', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }, ev?.repeat_rule)}</select></label>
 ${toggle('Remind me in the CRM', 'alert', ev?.reminder_minutes != null)}
 ${input('Minutes before', 'minutes', ev?.reminder_minutes ?? 15, 'number', 'min="0" max="10080" step="1" required')}
 <small>Alerts appear in Today. All-day alerts use 6:30 am Adelaide time. Email delivery is not enabled.</small>
 ${contacts.length ? `<details ${ev?.contact_ids?.length ? 'open' : ''}><summary>Linked contacts</summary><div class="choices">${contacts.map((c) => `<label class="toggle"><input name="people" type="checkbox" value="${esc(c.id)}" ${ev?.contact_ids?.includes(c.id) ? 'checked' : ''}>${esc(nameOf(c))}</label>`).join('')}</div></details>` : ''}
 `,
    (data) => {
      const first = data.get('date'),
        last = data.get('end_date'),
        start = data.get('start') || '',
        end = data.get('end') || '',
        all = data.has('all_day');
      if (
        last < first ||
        (!all && end && (!start || (last === first && end <= start)))
      )
        throw Error('Choose an end after the start.');
      if (data.get('repeat') !== 'never' && distance(first, last) > 365)
        throw Error('Choose a shorter repeating event.');
      return save(
        'events',
        {
          title: required(data.get('title')),
          date: first,
          end_date: last,
          time: start,
          end_time: end,
          all_day: all || !start,
          location: data.get('location').trim(),
          repeat_rule: data.get('repeat'),
          contact_ids: data.getAll('people'),
          reminder_minutes: data.has('alert')
            ? Number(data.get('minutes'))
            : null,
        },
        ev,
        id,
      );
    },
    ev ? () => save('events', null, ev) : null,
  );
  const f = form.elements;
  let previous = date;
  f.date.onchange = () => {
    if (f.date.value) {
      if (previous && f.end_date.value)
        f.end_date.value = shift(
          f.date.value,
          Math.max(0, distance(previous, f.end_date.value)),
        );
      previous = f.date.value;
    }
  };
  const sync = () => {
    f.start.disabled = f.end.disabled = f.all_day.checked;
    f.minutes.disabled = !f.alert.checked;
    f.minutes.parentElement.hidden = !f.alert.checked;
  };
  f.all_day.onchange = f.alert.onchange = sync;
  sync();
}
